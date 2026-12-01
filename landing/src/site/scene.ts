import {
  LENS,
  buildDust,
  cameraMesh,
  meshOutline,
  normalize,
  type Vec3,
} from "./camera";

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export type CameraGeometry = {
  /** The lathed body. */
  mesh: Vec3[];
  /** The mesh, then the sparks that hang around it. */
  points: Vec3[];
  edges: Array<[number, number]>;
  faces: Array<[number, number, number]>;
};

/**
 * Build the camera once. Everything the renderer needs that never changes — the
 * mesh, its edges, the sparks around it — is here; the frame only projects it.
 */
export function buildCamera(segments = 64, dust = 420): CameraGeometry {
  const { verts, edges, faces } = cameraMesh(segments);
  return { mesh: verts, points: verts.concat(buildDust(dust)), edges, faces };
}

export type SceneTheme = "dark" | "light";

export type SceneOptions = {
  width: number;
  height: number;
  /** Which palette to draw with. Defaults to dark, how the page was designed. */
  theme?: SceneTheme;
  /** Scroll through the page, 0 → 1. */
  progress: number;
  /** Seconds, for the sway and the breathing contour. */
  time: number;
  /** Pointer tilt, already smoothed by the caller. */
  tiltX: number;
  tiltY: number;
  /** Pinch zoom from hand control: 1 is the resting size. */
  zoom?: number;
};

/** Reused across frames so a 60fps loop allocates nothing per point. */
let scratch: {
  total: number;
  screenX: Float32Array;
  screenY: Float32Array;
  depth: Float32Array;
  viewX: Float32Array;
  viewY: Float32Array;
  viewZ: Float32Array;
} | null = null;

function buffers(total: number) {
  if (!scratch || scratch.total !== total) {
    scratch = {
      total,
      screenX: new Float32Array(total),
      screenY: new Float32Array(total),
      depth: new Float32Array(total),
      viewX: new Float32Array(total),
      viewY: new Float32Array(total),
      viewZ: new Float32Array(total),
    };
  }
  return scratch;
}

/**
 * A key light from the upper left, in front of the object. Without it the
 * wireframe is a tangle of equal lines and the camera has no volume at all.
 */
const LIGHT: Vec3 = normalize([-0.45, 0.6, -0.66]);

/** Six steps of flat shading, from the shadow side to the lit side. */
const SHADE_STEPS = 6;

type Palette = {
  /** How ink is laid over the body: additive on the dark stage, ordinary on paper. */
  ink: GlobalCompositeOperation;
  shade: (step: number, alpha: number) => string;
  edge: (near: number) => string;
  dot: (near: number, strongest: number) => string;
  core: (progress: number) => [string, string];
  apertureGlow: (fade: number) => string;
  aperture: (fade: number) => string;
  glass: (fade: number) => string;
  specular: (fade: number) => [string, string];
  lamp: (blink: number, fade: number) => [string, string];
  rimShadow: string;
  rimNear: (rim: number) => string;
  rimFar: (rim: number) => string;
  /**
   * On paper, the edges on the far side of the body do not glow away — they sit
   * on top of each other and read as smudges, so they are culled.
   */
  cullFar: boolean;
};

/**
 * A dark, desaturated body: the light does the shaping, the wireframe carries
 * the detail. Lit too brightly it stops being a scan and becomes a balloon.
 */
const DARK: Palette = {
  ink: "lighter",
  shade: (step, alpha) => {
    const t = step / (SHADE_STEPS - 1);
    return `rgba(${Math.round(13 + 18 * t)}, ${Math.round(17 + 26 * t)}, ${Math.round(30 + 48 * t)}, ${alpha})`;
  },
  edge: (near) => `rgba(176, 198, 255, ${0.035 + near * 0.17})`,
  dot: (near, strongest) => `rgba(226, 236, 255, ${0.04 + near * strongest})`,
  core: (progress) => [
    `rgba(255, 96, 72, ${0.34 * (1 - progress * 0.6)})`,
    `rgba(190, 62, 140, ${0.14 * (1 - progress * 0.6)})`,
  ],
  apertureGlow: (fade) => `rgba(120, 150, 255, ${0.22 * fade})`,
  aperture: (fade) => `rgba(226, 238, 255, ${0.75 * fade})`,
  glass: (fade) => `rgba(150, 178, 255, ${0.28 * fade})`,
  specular: (fade) => [`rgba(236, 243, 255, ${0.5 * fade})`, `rgba(255, 255, 255, ${0.75 * fade})`],
  lamp: (blink, fade) => [
    `rgba(255, 122, 92, ${0.16 * blink * fade})`,
    `rgba(255, 176, 140, ${0.9 * blink * fade})`,
  ],
  rimShadow: "rgba(120, 152, 255, 0.9)",
  rimNear: (rim) => `rgba(208, 220, 255, ${0.8 * rim})`,
  rimFar: (rim) => `rgba(88, 118, 255, ${0.18 * rim})`,
  cullFar: false,
};

/**
 * The same object on paper. The body is a shade *darker* than the page, so the
 * light still shapes it, and the ink is dark blue rather than a glow — additive
 * light on a light background is invisible.
 */
const PAPER: Palette = {
  ink: "source-over",
  shade: (step, alpha) => {
    const t = step / (SHADE_STEPS - 1);
    return `rgba(${Math.round(210 + 42 * t)}, ${Math.round(212 + 40 * t)}, ${Math.round(220 + 28 * t)}, ${alpha})`;
  },
  edge: (near) => `rgba(26, 34, 74, ${0.05 + near * 0.26})`,
  dot: (near, strongest) => `rgba(18, 24, 60, ${0.04 + near * strongest * 0.8})`,
  core: (progress) => [
    `rgba(86, 116, 255, ${0.1 * (1 - progress * 0.6)})`,
    `rgba(150, 130, 255, ${0.04 * (1 - progress * 0.6)})`,
  ],
  apertureGlow: (fade) => `rgba(96, 128, 255, ${0.2 * fade})`,
  aperture: (fade) => `rgba(30, 40, 110, ${0.72 * fade})`,
  glass: (fade) => `rgba(44, 58, 130, ${0.34 * fade})`,
  specular: (fade) => [`rgba(255, 255, 255, ${0.55 * fade})`, `rgba(255, 255, 255, ${0.95 * fade})`],
  lamp: (blink, fade) => [
    `rgba(255, 120, 80, ${0.14 * blink * fade})`,
    `rgba(226, 98, 58, ${0.92 * blink * fade})`,
  ],
  rimShadow: "rgba(90, 120, 255, 0.5)",
  rimNear: (rim) => `rgba(26, 40, 104, ${0.6 * rim})`,
  rimFar: (rim) => `rgba(60, 88, 200, ${0.14 * rim})`,
  cullFar: true,
};

const palette = (theme: SceneTheme | undefined): Palette => (theme === "light" ? PAPER : DARK);

/** Points around a circle in the lens plane, for the drawn lens detail. */
function lensRing(radius: number, z: number, count = 72): Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    points.push([Math.cos(angle) * radius, Math.sin(angle) * radius, z]);
  }
  return points;
}

/**
 * Draw one frame of the hero.
 *
 * Kept free of the DOM on purpose: the component hands it a canvas context and
 * the scroll position, and a test can hand it a headless canvas and look at the
 * pixels.
 */
export function drawScene(
  ctx: CanvasRenderingContext2D,
  camera: CameraGeometry,
  { width, height, progress, time, tiltX, tiltY, theme, zoom = 1 }: SceneOptions,
): void {
  const P = palette(theme);
  const { mesh, points, edges } = camera;
  const total = points.length;
  const { screenX, screenY, depth, viewX, viewY, viewZ } = buffers(total);

  // Never dead-on. A camera seen face-on is a rounded square with circles on it;
  // turned to three quarters you can see the depth of the body and the barrel,
  // and the object reads as a device. It turns further as you scroll, swaying
  // around that view rather than spinning.
  const rest = 0.46;
  const turn = -1.05 * Math.min(1, progress / 0.9);
  const yaw = rest + Math.sin(time * 0.24) * (0.13 - progress * 0.08) + turn + tiltY;
  const pitch = 0.17 + Math.sin(time * 0.17) * 0.035 + tiltX;

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosX = Math.cos(pitch);
  const sinX = Math.sin(pitch);

  const cx = width / 2;
  const cy = height / 2 - progress * 40;
  // Holds the whole device in frame through the first screen, then blows past
  // the edges: the lattice state.
  const scale = Math.min(width, height) * (0.4 + 0.8 * progress ** 1.7) * zoom;

  /** Object space → canvas, with the view depth kept for culling. */
  const project = (px: number, py: number, pz: number): [number, number, number] => {
    const x1 = px * cosY + pz * sinY;
    const z1 = -px * sinY + pz * cosY;
    const y1 = py * cosX - z1 * sinX;
    const z2 = py * sinX + z1 * cosX;
    const perspective = 3.4 / (3.4 + z2);
    // Object space is y-up; the canvas is y-down.
    return [cx + x1 * scale * perspective, cy - y1 * scale * perspective, z2];
  };

  for (let i = 0; i < total; i += 1) {
    const [x, y, z] = points[i];
    const x1 = x * cosY + z * sinY;
    const z1 = -x * sinY + z * cosY;
    const y1 = y * cosX - z1 * sinX;
    const z2 = y * sinX + z1 * cosX;
    const perspective = 3.4 / (3.4 + z2);
    screenX[i] = cx + x1 * scale * perspective;
    screenY[i] = cy - y1 * scale * perspective;
    depth[i] = (1 - z2) / 2;
    viewX[i] = x1;
    viewY[i] = y1;
    viewZ[i] = z2;
  }

  const projectedMesh: Array<[number, number]> = [];
  for (let i = 0; i < mesh.length; i += 1) {
    projectedMesh.push([screenX[i], screenY[i]]);
  }

  ctx.clearRect(0, 0, width, height);

  // Flat shading, bucket by bucket: each bucket becomes one path and one fill
  // instead of three thousand, and backfacing triangles never make it in.
  const shadeBuckets: number[][] = Array.from({ length: SHADE_STEPS }, () => []);
  const facing = new Uint8Array(camera.faces.length);
  for (let f = 0; f < camera.faces.length; f += 1) {
    const [a, b, c] = camera.faces[f];
    const ax = viewX[a];
    const ay = viewY[a];
    const az = viewZ[a];
    const abx = viewX[b] - ax;
    const aby = viewY[b] - ay;
    const abz = viewZ[b] - az;
    const acx = viewX[c] - ax;
    const acy = viewY[c] - ay;
    const acz = viewZ[c] - az;

    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length;
    ny /= length;
    nz /= length;

    // Winding survives the lathe, so a normal pointing away is a backface —
    // culled, not flipped. Flipping shades the inside of the barrel as if it
    // were lit.
    if (nz > 0) continue;
    facing[f] = 1;

    const lambert = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
    const step = Math.max(
      0,
      Math.min(SHADE_STEPS - 1, Math.floor(lambert ** 0.85 * SHADE_STEPS)),
    );
    shadeBuckets[step].push(
      screenX[a], screenY[a],
      screenX[b], screenY[b],
      screenX[c], screenY[c],
    );
  }

  // The body fades as the camera outgrows the frame: at that size the flat
  // shading faceting is the most visible thing on screen, and the lattice is
  // the point anyway.
  const shadeAlpha = 0.92 - 0.5 * clamp01((progress - 0.4) / 0.4);

  ctx.globalCompositeOperation = "source-over";
  for (let step = 0; step < shadeBuckets.length; step += 1) {
    const list = shadeBuckets[step];
    if (list.length === 0) continue;
    ctx.fillStyle = P.shade(step, shadeAlpha);
    ctx.beginPath();
    for (let k = 0; k < list.length; k += 6) {
      ctx.moveTo(list[k], list[k + 1]);
      ctx.lineTo(list[k + 2], list[k + 3]);
      ctx.lineTo(list[k + 4], list[k + 5]);
      ctx.closePath();
    }
    ctx.fill();
  }

  ctx.globalCompositeOperation = P.ink;

  // The lens, lit from inside: a warm core behind the glass, as if the thing
  // were looking back at you.
  const [lensX, lensY] = project(0, 0, LENS.aperture.z);
  const lensRadius = LENS.aperture.radius * scale * 0.92;
  const glow = ctx.createRadialGradient(lensX, lensY, 0, lensX, lensY, Math.max(1, lensRadius * 3.4));
  const [coreNear, coreFar] = P.core(progress);
  glow.addColorStop(0, coreNear);
  glow.addColorStop(0.35, coreFar);
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Mesh, bucketed by depth so it is five strokes instead of four thousand.
  const buckets: number[][] = [[], [], [], [], []];
  for (const [a, b] of edges) {
    if (P.cullFar && viewZ[a] > 0 && viewZ[b] > 0) continue;
    const d = (depth[a] + depth[b]) / 2;
    buckets[Math.min(4, Math.floor(d * 5))].push(a, b);
  }
  for (let bucket = 0; bucket < buckets.length; bucket += 1) {
    const list = buckets[bucket];
    if (list.length === 0) continue;
    const near = bucket / 4;
    ctx.strokeStyle = P.edge(near);
    ctx.lineWidth = 0.55 + near * 0.5;
    ctx.beginPath();
    for (let k = 0; k < list.length; k += 2) {
      ctx.moveTo(screenX[list[k]], screenY[list[k]]);
      ctx.lineTo(screenX[list[k + 1]], screenY[list[k + 1]]);
    }
    ctx.stroke();
  }

  // Vertices and sparks, batched into ten paths: three thousand fillRect calls
  // a frame is most of the frame budget.
  const dotPaths = [[], [], [], [], [], [], [], [], [], []] as number[][];
  for (let i = 0; i < total; i += 1) {
    if (P.cullFar && i < mesh.length && viewZ[i] > 0) continue;
    const d = depth[i];
    const size = 0.6 + d * 1.7;
    const layer = i < mesh.length ? 0 : 1;
    const bucket = Math.min(4, Math.floor(d * 5));
    dotPaths[layer * 5 + bucket].push(screenX[i] - size / 2, screenY[i] - size / 2, size);
  }
  for (let b = 0; b < dotPaths.length; b += 1) {
    const list = dotPaths[b];
    if (list.length === 0) continue;
    const near = (b % 5) / 4;
    const strongest = b < 5 ? 0.8 : 0.45;
    ctx.fillStyle = P.dot(near, strongest);
    ctx.beginPath();
    for (let k = 0; k < list.length; k += 3) {
      ctx.rect(list[k], list[k + 1], list[k + 2], list[k + 2]);
    }
    ctx.fill();
  }

  // The lens is the subject: an aperture ring, a rim of glass, and one specular
  // wedge on the dome. All projected through the same transform as the mesh, so
  // they stay on the device as it turns.
  const lensFade = 1 - 0.65 * clamp01((progress - 0.45) / 0.4);
  if (lensFade > 0.02) {
    const strokeRing = (radius: number, z: number, width: number, colour: string) => {
      const ring = lensRing(radius, z).map(([px, py, pz]) => project(px, py, pz));
      ctx.beginPath();
      for (let i = 0; i < ring.length; i += 1) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        if (a[2] > 0 && b[2] > 0) continue; // behind the body
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.stroke();
    };

    strokeRing(LENS.aperture.radius, LENS.aperture.z, 3.4, P.apertureGlow(lensFade));
    strokeRing(LENS.aperture.radius, LENS.aperture.z, 1.5, P.aperture(lensFade));
    strokeRing(LENS.glass.radius, LENS.glass.z, 1, P.glass(lensFade));

    // A specular wedge up and to the left, the way a glass dome catches a key
    // light: a short arc, thick, fading at both ends.
    const highlight: Array<[number, number, number]> = [];
    for (let i = 0; i <= 24; i += 1) {
      const angle = Math.PI * (0.62 + (i / 24) * 0.3);
      const radius = 0.15;
      const [sx, sy, sz] = project(
        Math.cos(angle) * radius,
        Math.sin(angle) * radius,
        LENS.glass.z - 0.055,
      );
      highlight.push([sx, sy, sz]);
    }
    ctx.beginPath();
    for (let i = 0; i < highlight.length; i += 1) {
      const [px, py] = highlight[i];
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    const [specularWide, specular] = P.specular(lensFade);
    ctx.strokeStyle = specularWide;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = specular;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // The lamp: the one thing on a camera that says it is on.
    const [ledX, ledY, ledZ] = project(LENS.led[0], LENS.led[1], LENS.led[2]);
    if (ledZ < 0) {
      const blink = 0.55 + 0.45 * Math.sin(time * 2.2);
      const [lampHalo, lampCore] = P.lamp(blink, lensFade);
      ctx.fillStyle = lampHalo;
      ctx.beginPath();
      ctx.arc(ledX, ledY, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lampCore;
      ctx.beginPath();
      ctx.arc(ledX, ledY, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The contour: the boundary between the faces that point at you and the faces
  // that do not — the object's actual silhouette, taken from its own geometry.
  // Computed this way it cannot drift off the camera, and it follows the corners
  // of the bezel exactly instead of averaging them away.
  const shell = clamp01((progress - 0.44) / 0.3) * (1 - clamp01((progress - 0.84) / 0.14));
  // A faint rim even at rest: the device needs an edge to sit against the dark,
  // and the full glow still arrives with the scroll.
  const rim = 0.12 + 0.88 * shell;
  if (rim > 0.01) {
    const loops = meshOutline(camera.faces, facing);
    if (loops.length > 0 && loops[0].length > 8) {
      // A couple of pixels of air, so the rim sits outside the wireframe rather
      // than on top of the last row of dots.
      const lift = 1.012 + 0.006 * Math.sin(time * 1.6);
      const outline = loops[0].map((index) => [cx + (screenX[index] - cx) * lift + 0.8, cy + (screenY[index] - cy) * lift + 0.8]);

      ctx.beginPath();
      ctx.moveTo(outline[0][0], outline[0][1]);
      for (let i = 1; i < outline.length; i += 1) ctx.lineTo(outline[i][0], outline[i][1]);
      ctx.closePath();

      ctx.shadowColor = P.rimShadow;
      ctx.shadowBlur = 26;
      ctx.strokeStyle = P.rimNear(rim);
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.shadowBlur = 58;
      ctx.strokeStyle = P.rimFar(rim);
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  ctx.globalCompositeOperation = "source-over";
}

/** Trace a closed Catmull-Rom spline through the outline. */
export function traceClosedPath(
  ctx: CanvasRenderingContext2D,
  points: Array<[number, number]>,
): void {
  const count = points.length;
  if (count < 3) return;

  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);

  for (let i = 0; i < count; i += 1) {
    const previous = points[(i - 1 + count) % count];
    const current = points[i];
    const next = points[(i + 1) % count];
    const after = points[(i + 2) % count];
    ctx.bezierCurveTo(
      current[0] + (next[0] - previous[0]) / 6,
      current[1] + (next[1] - previous[1]) / 6,
      next[0] - (after[0] - current[0]) / 6,
      next[1] - (after[1] - current[1]) / 6,
      next[0],
      next[1],
    );
  }

  ctx.closePath();
}
