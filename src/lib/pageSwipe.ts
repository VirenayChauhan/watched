/**
 * What a swipe means on a dashboards-and-panels page.
 *
 * The landing page swipes between scroll stops; a room has no stops, it has one
 * long dashboard. So a swipe pages it by most of a screen — the same direction
 * sense as the landing page (swipe left = on through the page), so the two
 * screens cannot teach conflicting habits.
 *
 * Pure maths, kept out of the component so it can be tested without a browser.
 */

/** How much of the viewport one swipe covers. Most of a screen, so context overlaps. */
const SWIPE_SCREEN = 0.82;

export function nextScrollTop(
  current: number,
  viewport: number,
  direction: "left" | "right",
  max: number,
): number {
  const step = Math.max(1, Math.round(viewport * SWIPE_SCREEN));
  const target = direction === "left" ? current + step : current - step;
  // Never off either end: a swipe at the bottom is a no-op, not a jump.
  return Math.max(0, Math.min(Math.max(0, max), target));
}

/** Page the current document by one screen in the swipe's direction. */
export function pageBy(direction: "left" | "right"): void {
  if (typeof window === "undefined") return;
  const root = document.scrollingElement ?? document.documentElement;
  const max = Math.max(0, root.scrollHeight - window.innerHeight);
  window.scrollTo({
    top: nextScrollTop(window.scrollY, window.innerHeight, direction, max),
    behavior: "smooth",
  });
}
