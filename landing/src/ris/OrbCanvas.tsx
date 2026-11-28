import { useEffect, useRef } from "react";
import { buildDust, icosphere, type Vec3 } from "./sphere";

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export function OrbCanvas({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { verts, edges } = icosphere(2);
    const dust = buildDust(540);
    const total = verts.length + dust.length;
    const points: Vec3[] = verts.concat(dust);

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
    let rotation = -0.6;
    let last = performance.now();
    let frame = 0;

    const onPointerMove = (event: PointerEvent) => {
      pointerX = (event.clientX / window.innerWidth) * 2 - 1;
      pointerY = (event.clientY / window.innerHeight) * 2 - 1;
    };

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const viewport = window.innerHeight || 1;
      const progress = clamp01(window.scrollY / (viewport * 0.92));

      tiltX += (pointerY * 0.1 - tiltX) * 0.06;
      tiltY += (pointerX * 0.16 - tiltY) * 0.06;
      rotation += dt * (0.11 + progress * 0.3);

      const yaw = rotation + tiltY;
      const pitch = -0.24 + tiltX;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosX = Math.cos(pitch);
      const sinX = Math.sin(pitch);

      const cx = width / 2;
      const cy = height / 2;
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

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      // Warm core: the cluster of nodes that reads red in the middle-left.
      const coreX = cx - scale * 0.2;
      const coreY = cy + scale * 0.04;
      const core = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, scale * 0.78);
      core.addColorStop(0, `rgba(255, 96, 72, ${0.2 * (1 - progress)})`);
      core.addColorStop(0.45, `rgba(190, 62, 140, ${0.07 * (1 - progress)})`);
      core.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, width, height);

      // Mesh, bucketed by depth so it is five strokes instead of five hundred.
      const buckets: number[][] = [[], [], [], [], []];
      for (const [a, b] of edges) {
        const d = (depth[a] + depth[b]) / 2;
        buckets[Math.min(4, Math.floor(d * 5))].push(a, b);
      }
      for (let bucket = 0; bucket < buckets.length; bucket += 1) {
        const list = buckets[bucket];
        if (list.length === 0) continue;
        const near = bucket / 4;
        ctx.strokeStyle = `rgba(176, 198, 255, ${0.04 + near * 0.19})`;
        ctx.lineWidth = 0.6 + near * 0.55;
        ctx.beginPath();
        for (let k = 0; k < list.length; k += 2) {
          ctx.moveTo(screenX[list[k]], screenY[list[k]]);
          ctx.lineTo(screenX[list[k + 1]], screenY[list[k + 1]]);
        }
        ctx.stroke();
      }

      // Nodes and sparks.
      for (let i = 0; i < total; i += 1) {
        const d = depth[i];
        const size = 0.7 + d * 1.9;
        ctx.fillStyle = `rgba(226, 236, 255, ${0.05 + d * (i < verts.length ? 0.85 : 0.5)})`;
        ctx.fillRect(screenX[i] - size / 2, screenY[i] - size / 2, size, size);
      }

      // The shell: a glowing, breathing outline that arrives with the scroll.
      const shell = clamp01((progress - 0.1) / 0.32);
      if (shell > 0) {
        const radius = scale * 0.88;
        const steps = 168;
        ctx.beginPath();
        for (let i = 0; i <= steps; i += 1) {
          const angle = (i / steps) * Math.PI * 2;
          const wobble =
            1 +
            0.058 * Math.sin(3 * angle + now * 0.0007) +
            0.042 * Math.sin(5 * angle - now * 0.0005) +
            0.028 * Math.sin(7 * angle + now * 0.0011);
          const r = radius * wobble;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r * 0.97;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.shadowColor = "rgba(120, 152, 255, 0.9)";
        ctx.shadowBlur = 26;
        ctx.strokeStyle = `rgba(208, 220, 255, ${0.85 * shell})`;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.shadowBlur = 58;
        ctx.strokeStyle = `rgba(88, 118, 255, ${0.2 * shell})`;
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.shadowBlur = 0;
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
