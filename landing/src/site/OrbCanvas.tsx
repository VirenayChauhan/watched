import { useEffect, useRef } from "react";
import { buildCamera, drawScene } from "./scene";
import type { Theme } from "./useTheme";

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * The hero: a webcam made of points and lines.
 *
 * The geometry and the drawing both live in `scene.ts` / `camera.ts`; this
 * component only owns the lifecycle — one canvas, one resize handler, one
 * animation frame loop — and feeds it the scroll position and the pointer tilt.
 *
 * The body is a lathed profile (a squircle cross-section, revolved), which is
 * how a real camera is built: one silhouette turned. It faces you at rest and
 * turns to three quarters as you scroll, so the barrel and the glass read as
 * solid — then the wireframe takes over.
 */
export function OrbCanvas({
  className = "",
  theme = "dark",
  zoom = 1,
}: {
  className?: string;
  theme?: Theme;
  zoom?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // The frame loop is started once and reads the palette from here, so a theme
  // change recolours the next frame instead of tearing the loop down.
  const themeRef = useRef<Theme>(theme);
  themeRef.current = theme;
  // Pinch zoom arrives from hand control several times a second; the loop reads
  // it here so a prop change never restarts the animation.
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const redraw = useRef<(() => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const camera = buildCamera();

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

      drawScene(ctx, camera, {
        width,
        height,
        progress,
        time: now / 1000,
        tiltX,
        tiltY,
        theme: themeRef.current,
        zoom: zoomRef.current,
      });

      if (!reduced) frame = window.requestAnimationFrame(draw);
    };

    redraw.current = () => draw(performance.now());
    frame = window.requestAnimationFrame(draw);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("resize", resize);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", resize);
    };
  }, []);

  // Only matters when motion is reduced: no loop is running, so the one frame
  // that is on the canvas has to be repainted in the new palette.
  useEffect(() => {
    redraw.current?.();
  }, [theme]);

  return <canvas ref={canvasRef} className={`orb ${className}`.trim()} aria-hidden="true" />;
}
