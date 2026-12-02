import { useCallback, useEffect, useRef, useState } from "react";

export type Theme = "dark" | "light";

const STORAGE_KEY = "watched:theme";

/**
 * The one theme variable on the page.
 *
 * Read order: what you last chose, then what your operating system says, then
 * dark — which is how the page was designed. The choice is written onto <html>
 * as `data-theme`, so every colour is a variable swap in CSS and the canvas gets
 * a palette of its own (see `palette()` in scene.ts).
 */
function read(): Theme {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // Private mode, or storage turned off. The OS preference still works.
  }
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function useTheme(): {
  theme: Theme;
  /** Swap themes, revealing the new one from a point on screen. */
  toggle: (origin?: { x: number; y: number }) => void;
} {
  const [theme, setTheme] = useState<Theme>(() => (typeof window === "undefined" ? "dark" : read()));
  const animating = useRef(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Storage is optional; the page is still themed for this visit.
    }
  }, [theme]);

  const toggle = useCallback(
    (origin?: { x: number; y: number }) => {
      if (animating.current) return;
      const next: Theme = theme === "dark" ? "light" : "dark";
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      // No view transitions (Safari 17 and older, Firefox) or motion turned off:
      // swap, don't sweep.
      if (reduced || typeof document.startViewTransition !== "function") {
        setTheme(next);
        return;
      }

      const x = origin?.x ?? window.innerWidth - 60;
      const y = origin?.y ?? 44;
      // Far enough to cover the corner furthest from the button.
      const radius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );

      animating.current = true;
      const transition = document.startViewTransition(() => setTheme(next));
      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${radius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 620,
              easing: "cubic-bezier(0.32, 0.72, 0, 1)",
              pseudoElement: "::view-transition-new(root)",
            },
          );
        })
        .catch(() => setTheme(next));
      transition.finished.finally(() => {
        animating.current = false;
      });
    },
    [theme],
  );

  return { theme, toggle };
}
