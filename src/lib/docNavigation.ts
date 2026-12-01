/**
 * How a hand drives the document: turning pages and zooming.
 *
 * The guard's document lives in one scroll container (`.guard-surface`), so a
 * "page" is a screenful of that container and turning one is a scroll to the
 * next multiple of the page height — snapped, not free-scrolled, because a swipe
 * that lands halfway through a paragraph is not a page turn.
 *
 * Pure maths, kept out of the component so it can be tested without a browser.
 */

/** A page is most of the viewport, so the last line of one is still the first of the next. */
const PAGE_FRACTION = 0.92;

/** The zoom the viewer will render, whatever the hand asks for. */
export const DOC_MIN_ZOOM = 0.85;
export const DOC_MAX_ZOOM = 1.8;

export function pageHeight(viewport: number): number {
  return Math.max(1, Math.round(viewport * PAGE_FRACTION));
}

/** How many pages the document has, at least one — an empty document is still a page. */
export function pageCount(scrollHeight: number, viewport: number): number {
  return Math.max(1, Math.ceil(Math.max(0, scrollHeight) / pageHeight(viewport)));
}

/** Which page is on screen right now. */
export function pageIndex(scrollTop: number, viewport: number, scrollHeight: number): number {
  const count = pageCount(scrollHeight, viewport);
  const index = Math.round(Math.max(0, scrollTop) / pageHeight(viewport));
  return Math.min(count - 1, Math.max(0, index));
}

/**
 * Where to scroll for the next or previous page.
 *
 * Clamped in both directions: a swipe at the last page stays at the last page
 * rather than suggesting there is more, and the final stop never scrolls past
 * what the document can actually show (the last page is often short).
 */
export function nextPageTop(
  scrollTop: number,
  viewport: number,
  scrollHeight: number,
  direction: "left" | "right",
): number {
  const step = pageHeight(viewport);
  const count = pageCount(scrollHeight, viewport);
  const current = pageIndex(scrollTop, viewport, scrollHeight);
  const next = Math.min(count - 1, Math.max(0, current + (direction === "left" ? 1 : -1)));
  const maxScroll = Math.max(0, Math.round(scrollHeight) - Math.round(viewport));
  return Math.min(maxScroll, next * step);
}

/** Keep the hand's zoom inside what the viewer can render. */
export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(DOC_MAX_ZOOM, Math.max(DOC_MIN_ZOOM, zoom));
}

/** A human label for the page counter, e.g. "2 / 5". */
export function pageLabel(scrollTop: number, viewport: number, scrollHeight: number): string {
  return `${pageIndex(scrollTop, viewport, scrollHeight) + 1} / ${pageCount(scrollHeight, viewport)}`;
}
