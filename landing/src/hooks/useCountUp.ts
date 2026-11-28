import { useEffect, useState } from "react";

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Counts 0 → `to` with easeOutCubic, starting after `delay`. Returns an
 * integer; the caller adds the "k+" suffix.
 */
export function useCountUp({
  to,
  duration = 2000,
  delay = 1200,
}: {
  to: number;
  duration?: number;
  delay?: number;
}) {
  const [value, setValue] = useState(prefersReducedMotion() ? to : 0);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setValue(to);
      return;
    }

    let frame = 0;
    let startedAt = 0;

    const tick = (now: number) => {
      if (!startedAt) startedAt = now;
      const progress = Math.min(1, (now - startedAt) / duration);
      setValue(Math.round(to * easeOutCubic(progress)));
      if (progress < 1) frame = window.requestAnimationFrame(tick);
    };

    const start = window.setTimeout(() => {
      frame = window.requestAnimationFrame(tick);
    }, delay);

    return () => {
      window.clearTimeout(start);
      window.cancelAnimationFrame(frame);
    };
  }, [to, duration, delay]);

  return value;
}
