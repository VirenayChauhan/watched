import { useEffect, useState } from "react";
import { prefersReducedMotion } from "./useCountUp";

/**
 * Types `text` one character at a time after `delay`, at `speed` ms per
 * character. Only the character count lives in state, so a long heading is one
 * string slice per frame rather than a growing array.
 */
export function useTypewriter(
  text: string,
  { speed = 35, delay = 400 }: { speed?: number; delay?: number } = {},
) {
  const [count, setCount] = useState(prefersReducedMotion() ? text.length : 0);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setCount(text.length);
      return;
    }

    let typed = 0;
    let step = 0;
    setCount(0);

    const tick = () => {
      typed += 1;
      setCount(typed);
      if (typed < text.length) step = window.setTimeout(tick, speed);
    };

    const start = window.setTimeout(tick, delay);

    return () => {
      window.clearTimeout(start);
      window.clearTimeout(step);
    };
  }, [text, speed, delay]);

  return {
    typed: text.slice(0, count),
    typing: count < text.length,
    done: count >= text.length,
  };
}
