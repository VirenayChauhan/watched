import { useEffect, useRef } from "react";
import { buildHead, drawScene } from "./scene";

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * The hero: a head made of points and lines.
 *
 * The geometry and the drawing both live in `scene.ts`; this component only
 * owns the lifecycle — one canvas, one resize handler, one animation frame
 * loop — and feeds it the scroll position and the pointer tilt.
 *
 * The mesh is an icosphere (order 3 — 642 vertices, 1920 edges) deformed onto a
 * skull by `headPoint`, so the topology stays a closed sphere while the shape
 * becomes a face with eyes, brows, a nose, lips and a chin drawn on it. The
 * face points at the camera and sways rather than spinning all the way round: a
 * head seen from behind reads as a blob, and the subject here is a face being
 * noticed.
 */
export function OrbCanvas({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const head = buildHead();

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
      const viewport = window.innerHeight || 1;
      const progress = clamp01(window.scrollY / (viewport * 0.92));

      tiltX += (pointerY * 0.08 - tiltX) * 0.06;
      tiltY += (pointerX * 0.2 - tiltY) * 0.06;

      drawScene(ctx, head, {
        width,
        height,
        progress,
        time: now / 1000,
        tiltX,
        tiltY,
      });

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
