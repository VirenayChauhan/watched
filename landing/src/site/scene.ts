import {
  EYE_CENTERS,
  FACE_CURVES,
  buildDust,
  headPoint,
  icosphere,
  normalize,
  silhouette,
  type Vec3,
} from "./sphere";

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** How much ink each kind of facial line gets. */
const FEATURE_STYLE = {
  eye: { width: 1.5, alpha: 0.7, glow: 0.12 },
  brow: { width: 1.3, alpha: 0.5, glow: 0.1 },
  line: { width: 1.05, alpha: 0.42, glow: 0.08 },
} as const;

/** Structure rather than feature: these stay quieter so the face reads first. */
const QUIETER: Record<string, number> = {
  hairline: 0.18,
  chin: 0.34,
  "nose base": 0.46,
  "left crease": 0.34,
  "right crease": 0.34,
  "upper lip": 0.62,
  "lower lip": 0.62,
};

export type HeadGeometry = {
  /** The deformed icosphere. */
  mesh: Vec3[];
  /** The mesh, then the dust that hangs just off the surface. */
  points: Vec3[];
  edges: Array<[number, number]>;
  faces: Array<[number, number, number]>;
};

/**
 * Build the head once. Everything the renderer needs that never changes — the
 * mesh, its edges, the sparks around it — is here; the frame only projects it.
 */
export function buildHead(order = 4, dust = 560): HeadGeometry {
  const { verts, edges, faces } = icosphere(order);
  const mesh = verts.map(headPoint);
  const cloud = buildDust(dust).map((raw) => {
    const radius = Math.hypot(raw[0], raw[1], raw[2]);
    const surface = headPoint(normalize(raw));
    return [surface[0] * radius, surface[1] * radius, surface[2] * radius] as Vec3;
  });
  return { mesh, points: mesh.concat(cloud), edges, faces };
}

export type SceneOptions = {
  width: number;
  height: number;
  /** Scroll through the page, 0 → 1. */
  progress: number;
  /** Seconds, for the sway and the breathing contour. */
  time: number;
  /** Pointer tilt, already smoothed by the caller. */
  tiltX: number;
  tiltY: number;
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
 * A key light from the upper left, as any sculpt would be lit. Without it the
 * wireframe is a tangle of equal lines and the head has no volume at all.
 */
const LIGHT: Vec3 = normalize([-0.45, 0.62, -0.65]);

/** Six steps of flat shading, from the shadow side to the lit side. */
const SHADE_STEPS = 6;

/**
 * A dark, desaturated body: the light does the shaping, the wireframe carries
 * the detail. Lit too brightly it stops being a scan and becomes a balloon.
 */
const shadeColour = (step: number, alpha: number) => {
  const t = step / (SHADE_STEPS - 1);
  return `rgba(${Math.round(13 + 18 * t)}, ${Math.round(17 + 26 * t)}, ${Math.round(30 + 48 * t)}, ${alpha})`;
};

/**
 * Draw one frame of the hero.
 *
 * Kept free of the DOM on purpose: the component hands it a canvas context and
 * the scroll position, and a test can hand it a headless canvas and look at the
 * pixels.
 */
export function drawScene(
  ctx: CanvasRenderingContext2D,
  head: HeadGeometry,
  { width, height, progress, time, tiltX, tiltY }: SceneOptions,
): void {
  const { mesh, points, edges } = head;
  const total = points.length;
  const { screenX, screenY, depth, viewX, viewY, viewZ } = buffers(total);

  // A sway, not a spin — but the head turns towards profile by the time you are
  // a third of the way down, so the glowing contour traces a face seen from the
  // side. Negative yaw turns the nose to the right.
  // A quarter turn, no further: past that the face stops being the subject and
  // the head becomes a shape with a mask on one side of it.
  const turn = -0.72 * Math.min(1, progress / 0.9);
  const yaw = Math.sin(time * 0.24) * (0.3 - progress * 0.2) + turn + tiltY;
  const pitch = -0.08 + Math.sin(time * 0.17) * 0.05 + tiltX;

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosX = Math.cos(pitch);
  const sinX = Math.sin(pitch);

  const cx = width / 2;
  const cy = height / 2 - progress * 40;
  // Holds the whole head in frame through the first screen, where the face is
  // the point, then blows past the edges: the lattice state.
  const scale = Math.min(width, height) * (0.3 + 0.9 * progress ** 1.7);

  /** Head space → canvas, with the view depth kept for culling. */
  const project = (px: number, py: number, pz: number): [number, number, number] => {
    const x1 = px * cosY + pz * sinY;
    const z1 = -px * sinY + pz * cosY;
    const y1 = py * cosX - z1 * sinX;
    const z2 = py * sinX + z1 * cosX;
    const perspective = 3.4 / (3.4 + z2);
    // Head space is y-up; the canvas is y-down. Without the flip the whole
    // face is drawn upside down, which a symmetric skull hides and a nose does
    // not.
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
  // instead of five thousand, and backfacing triangles never make it in.
  const shadeBuckets: number[][] = Array.from({ length: SHADE_STEPS }, () => []);
  for (const [a, b, c] of head.faces) {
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

    // Winding survives the deformation, so a normal pointing away is a
    // backface — culled, not flipped. Flipping turned the folds beside the nose
    // and the mouth into black wedges.
    if (nz > 0) continue;

    const lambert = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
    // Above the hairline the same light lands on hair, not on skin.
    const argent = (viewY[a] + viewY[b] + viewY[c]) / 3 > 0.5 ? 2 : 0;
    const step = Math.max(
      0,
      Math.min(SHADE_STEPS - 1, Math.floor(lambert ** 0.85 * SHADE_STEPS) - argent),
    );
    shadeBuckets[step].push(
      screenX[a], screenY[a],
      screenX[b], screenY[b],
      screenX[c], screenY[c],
    );
  }

  // The body fades as the head outgrows the frame: at that size the flat
  // shading faceting is the most visible thing on screen, and the lattice is
  // the point anyway.
  const shadeAlpha = 0.92 - 0.5 * clamp01((progress - 0.4) / 0.4);

  ctx.globalCompositeOperation = "source-over";
  for (let step = 0; step < shadeBuckets.length; step += 1) {
    const list = shadeBuckets[step];
    if (list.length === 0) continue;
    ctx.fillStyle = shadeColour(step, shadeAlpha);
    ctx.beginPath();
    for (let k = 0; k < list.length; k += 6) {
      ctx.moveTo(list[k], list[k + 1]);
      ctx.lineTo(list[k + 2], list[k + 3]);
      ctx.lineTo(list[k + 4], list[k + 5]);
      ctx.closePath();
    }
    ctx.fill();
  }

  ctx.globalCompositeOperation = "lighter";

  // Warm core, behind the face.
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, scale * 0.85);
  glow.addColorStop(0, `rgba(255, 96, 72, ${0.16 * (1 - progress * 0.7)})`);
  glow.addColorStop(0.5, `rgba(190, 62, 140, ${0.06 * (1 - progress * 0.7)})`);
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Mesh, bucketed by depth so it is five strokes instead of two thousand.
  const buckets: number[][] = [[], [], [], [], []];
  for (const [a, b] of edges) {
    const d = (depth[a] + depth[b]) / 2;
    buckets[Math.min(4, Math.floor(d * 5))].push(a, b);
  }
  for (let bucket = 0; bucket < buckets.length; bucket += 1) {
    const list = buckets[bucket];
    if (list.length === 0) continue;
    const near = bucket / 4;
    ctx.strokeStyle = `rgba(176, 198, 255, ${0.035 + near * 0.17})`;
    ctx.lineWidth = 0.55 + near * 0.5;
    ctx.beginPath();
    for (let k = 0; k < list.length; k += 2) {
      ctx.moveTo(screenX[list[k]], screenY[list[k]]);
      ctx.lineTo(screenX[list[k + 1]], screenY[list[k + 1]]);
    }
    ctx.stroke();
  }

  // Vertices and sparks, batched into five paths per layer: three thousand
  // fillRect calls a frame is most of the frame budget.
  const dotPaths = [[], [], [], [], [], [], [], [], [], []] as number[][];
  for (let i = 0; i < total; i += 1) {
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
    ctx.fillStyle = `rgba(226, 236, 255, ${0.04 + near * strongest})`;
    ctx.beginPath();
    for (let k = 0; k < list.length; k += 3) {
      ctx.rect(list[k], list[k + 1], list[k + 2], list[k + 2]);
    }
    ctx.fill();
  }

  // The face: eyes, brows, nose, lips, chin, hairline — every point of it
  // built from the same surface as the mesh, so it sits on the face rather
  // than floating in front of it.
  // The face is the hook; once the head is bigger than the frame it is texture.
  const featureFade = 1 - 0.7 * clamp01((progress - 0.45) / 0.4);

  for (const curve of FACE_CURVES) {
    const projected = curve.points.map(([px, py, pz]) => project(px, py, pz));
    // Only the near half of the head counts. Without this the far eye and the
    // far brow are drawn straight through the wireframe once the head turns.
    let facing = 0;
    for (const point of projected) facing += clamp01((-0.05 - point[2]) / 0.3);
    facing = (facing / projected.length) * featureFade;
    if (facing < 0.04) continue;

    const style = FEATURE_STYLE[curve.kind];
    const last = projected.length - 1;

    ctx.beginPath();
    for (let i = 0; i < projected.length; i += 1) {
      const next = i === last ? (curve.closed ? 0 : -1) : i + 1;
      if (next < 0) break;
      const a = projected[i];
      const b = projected[next];
      if (a[2] > 0 || b[2] > 0) continue; // on the far side of the head
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }

    // A soft halo, then the line itself: two strokes, no shadow blur.
    ctx.strokeStyle = `rgba(150, 180, 255, ${style.glow * facing})`;
    ctx.lineWidth = style.width * 2.8;
    ctx.stroke();
    ctx.strokeStyle = `rgba(232, 241, 255, ${(QUIETER[curve.name] ?? style.alpha) * facing})`;
    ctx.lineWidth = style.width;
    ctx.stroke();
  }

  // Pupils: the one thing a detector really reports.
  for (const eye of EYE_CENTERS) {
    const [ex, ey, ez] = project(eye[0], eye[1], eye[2]);
    if (ez > 0) continue;
    const fade = clamp01((-0.05 - ez) / 0.3) * featureFade;
    ctx.fillStyle = `rgba(248, 252, 255, ${0.9 * fade})`;
    ctx.beginPath();
    ctx.arc(ex, ey, 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(120, 156, 255, ${0.35 * fade})`;
    ctx.beginPath();
    ctx.arc(ex, ey, 5.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // The contour: the head's own silhouette, lifted a few percent outward and
  // drawn with a glow. Because it is computed from the projected mesh, it
  // cannot drift away from the head — the outline is the head.
  const shell = clamp01((progress - 0.44) / 0.3) * (1 - clamp01((progress - 0.84) / 0.14));
  // A faint rim even at rest: the head needs an edge to sit against the dark,
  // and the full glow still arrives with the scroll.
  const rim = 0.13 + 0.87 * shell;
  if (rim > 0.01) {
    const outline = silhouette(projectedMesh, 60, 1.045 + 0.012 * Math.sin(time * 1.6));
    if (outline.length > 8) {
      traceClosedPath(ctx, outline);
      ctx.shadowColor = "rgba(120, 152, 255, 0.9)";
      ctx.shadowBlur = 26;
      ctx.strokeStyle = `rgba(208, 220, 255, ${0.8 * rim})`;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.shadowBlur = 58;
      ctx.strokeStyle = `rgba(88, 118, 255, ${0.18 * rim})`;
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
