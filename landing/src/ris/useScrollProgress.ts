import { useEffect, useState } from "react";

/**
 * Publishes scroll progress to CSS as `--p` (0 at the top, 1 once the second
 * section has taken over). Everything that fades or drifts reads that variable
 * in CSS, so scrolling never re-renders React.
 */
export function useScrollProgress(): boolean {
  // Only flips once per crossing, so scrolling still never re-renders the page.
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let frame = 0;
    let queued = false;

    const publish = () => {
      queued = false;
      const viewport = window.innerHeight || 1;
      const progress = Math.min(1, Math.max(0, window.scrollY / (viewport * 0.92)));
      document.documentElement.style.setProperty("--p", progress.toFixed(4));
      const next = progress > 0.2;
      setScrolled((previous) => (previous === next ? previous : next));
    };

    const onScroll = () => {
      if (queued) return;
      queued = true;
      frame = window.requestAnimationFrame(publish);
    };

    publish();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      document.documentElement.style.removeProperty("--p");
    };
  }, []);

  return scrolled;
}
