import { useEffect, useRef } from "react";
import { buildDust, headPoint, icosphere, normalize, silhouette, type Vec3 } from "./sphere";

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Eyes, on the surface: where a detector would put keypoints. */
const EYES: Vec3[] = [
  normalize([-0.34, 0.17, -0.92]),
  normalize([0.34, 0.17, -0.92]),
].map(headPoint);

/**
 * The hero: a head made of points and lines.
 *
 * The mesh is an icosphere (order 3 — 642 vertices, 1920 edges) deformed onto a
 * skull by `headPoint`, so the topology stays a closed sphere while the shape
 * becomes a face. The face points at the camera and sways, rather than spinning
 * all the way round: a head seen in profile reads as a blob, and the subject
 * here is a face being noticed.
 *
 * As the page scrolls, the head grows, a glowing profile is traced around it,
 * and by the second panel the mesh fills the frame as a lattice.
 */
export function OrbCanvas({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Geometry is built once; only the projection runs per frame.
    const { verts, edges } = icosphere(3);
    const mesh = verts.map(headPoint);
    const cloud = buildDust(520).map((raw) => {
      const radius = Math.hypot(raw[0], raw[1], raw[2]);
      const surface = headPoint(normalize(raw));
      return [
        surface[0] * radius,
        surface[1] * radius,
        surface[2] * radius,
      ] as Vec3;
    });

    const points: Vec3[] = mesh.concat(cloud);
    const total = points.length;

    const screenX = new Float32Array(total);
    const screenY = new Float32Array(total);
    const depth = new Float32Array(total);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    let pointerX = 0;
    let pointerY = 0;
    let tiltX = 0;
    let tiltY = 0;
    let frame = 0;

    const onPointerMove = (event: PointerEvent) => {
      pointerX = (event.clientX / window.innerWidth) * 2 - 1;
      pointerY = (event.clientY / window.innerHeight) * 2 - 1;
    };

    const draw = (now: number) => {
      const time = now / 1000;
      const viewport = window.innerHeight || 1;
      const progress = clamp01(window.scrollY / (viewport * 0.92));

      tiltX += (pointerY * 0.08 - tiltX) * 0.06;
      tiltY += (pointerX * 0.2 - tiltY) * 0.06;

      // A sway, not a spin — but the head turns towards profile by the time you
      // are a third of the way down, so the glowing contour traces a face seen
      // from the side. Negative yaw turns the nose to the right.
      const turn = -1.32 * Math.min(1, progress / 0.62);
      const yaw = Math.sin(time * 0.24) * (0.3 - progress * 0.2) + turn + tiltY;
      const pitch = -0.08 + Math.sin(time * 0.17) * 0.05 + tiltX;

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosX = Math.cos(pitch);
      const sinX = Math.sin(pitch);

      const cx = width / 2;
      const cy = height / 2 + scaleOffset(progress);
      const scale = Math.min(width, height) * (0.3 + progress * 0.98);

      for (let i = 0; i < total; i += 1) {
        const [x, y, z] = points[i];
        const x1 = x * cosY + z * sinY;
        const z1 = -x * sinY + z * cosY;
        const y1 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;
        const perspective = 3.4 / (3.4 + z2);
        screenX[i] = cx + x1 * scale * perspective;
        screenY[i] = cy + y1 * scale * perspective;
        depth[i] = (1 - z2) / 2;
      }

      const projectedMesh: Array<[number, number]> = [];
      for (let i = 0; i < mesh.length; i += 1) {
        projectedMesh.push([screenX[i], screenY[i]]);
      }

      ctx.clearRect(0, 0, width, height);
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

      // Vertices and sparks.
      for (let i = 0; i < total; i += 1) {
        const d = depth[i];
        const size = 0.6 + d * 1.7;
        ctx.fillStyle = `rgba(226, 236, 255, ${0.04 + d * (i < mesh.length ? 0.8 : 0.45)})`;
        ctx.fillRect(screenX[i] - size / 2, screenY[i] - size / 2, size, size);
      }

      // Eye keypoints: what a detector actually reports.
      for (const eye of EYES) {
        const x1 = eye[0] * cosY + eye[2] * sinY;
        const z1 = -eye[0] * sinY + eye[2] * cosY;
        const y1 = eye[1] * cosX - z1 * sinX;
        const z2 = eye[1] * sinX + z1 * cosX;
        if (z2 > 0.2) continue; // behind the head: no keypoint to draw
        const perspective = 3.4 / (3.4 + z2);
        const ex = cx + x1 * scale * perspective;
        const ey = cy + y1 * scale * perspective;
        const fade = clamp01((0.5 - z2) * 2);

        ctx.fillStyle = `rgba(236, 244, 255, ${0.85 * fade})`;
        ctx.beginPath();
        ctx.arc(ex, ey, 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(150, 180, 255, ${0.3 * fade})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(ex, ey, 7, 0, Math.PI * 2);
        ctx.stroke();
      }

      // The contour: the head's own silhouette, lifted a few percent outward
      // and drawn with a glow. Because it is computed from the projected mesh,
      // it cannot drift away from the head — the outline is the head.
      const shell =
        clamp01((progress - 0.44) / 0.3) * (1 - clamp01((progress - 0.84) / 0.14));
      if (shell > 0.01) {
        const outline = silhouette(projectedMesh, 60, 1.045 + 0.012 * Math.sin(time * 1.6));
        if (outline.length > 8) {
          traceClosedPath(ctx, outline);
          ctx.shadowColor = "rgba(120, 152, 255, 0.9)";
          ctx.shadowBlur = 26;
          ctx.strokeStyle = `rgba(208, 220, 255, ${0.8 * shell})`;
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.shadowBlur = 58;
          ctx.strokeStyle = `rgba(88, 118, 255, ${0.18 * shell})`;
          ctx.lineWidth = 6;
          ctx.stroke();
          ctx.shadowBlur = 0;
        }
      }

      ctx.globalCompositeOperation = "source-over";

      if (!reduced) frame = window.requestAnimationFrame(draw);
    };

    frame = window.requestAnimationFrame(draw);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("resize", resize);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className={`orb ${className}`.trim()} aria-hidden="true" />;
}

/** Nudge the head up a touch as it grows, so the chin clears the copy. */
function scaleOffset(progress: number) {
  return -progress * 40;
}

/** Trace a closed Catmull-Rom spline through the outline. */
function traceClosedPath(ctx: CanvasRenderingContext2D, points: Array<[number, number]>) {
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
