/**
 * Hand control, checked without a camera.
 *
 *     npm run test:hand
 *
 * Two jobs:
 *
 * 1. **The vocabulary.** Swipe turns a page, pinch zooms. What counts as each is
 *    decided in `src/lib/gestures.ts` from landmarks alone, so it can be tested
 *    against synthetic hands: open vs fist, travel vs drift, grip vs open hand.
 * 2. **What it does to the document.** Page turns snap and clamp, zoom stays
 *    inside what the viewer can render — `src/lib/docNavigation.ts`.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  GestureTracker,
  PINCH_GRIP,
  SWIPE_COOLDOWN,
  SWIPE_TRAVEL,
  TIP,
  handShape,
  zoomForPinch,
} from "../src/lib/gestures.ts";
import {
  DOC_MAX_ZOOM,
  DOC_MIN_ZOOM,
  clampZoom,
  nextPageTop,
  pageCount,
  pageHeight,
  pageIndex,
} from "../src/lib/docNavigation.ts";

const WRIST = 0;
const MIDDLE_MCP = 9;

/**
 * A hand, built to spec: `x`/`y` position, `scale` (distance from the lens),
 * `curl` (0 open, 1 fist) and `pinch` (thumb-to-index in palm widths).
 */
function hand({ x = 0.5, y = 0.5, scale = 1, curl = 0, pinch = 1.1 } = {}) {
  const s = 0.13 * scale;
  const at = (dx, dy) => ({ x: x + dx * s, y: y + dy * s });
  const points = new Array(21).fill(0).map(() => at(0, 0));

  points[WRIST] = at(0, 0.6);
  points[MIDDLE_MCP] = at(0, 0);

  const fingers = [
    ["index", -0.5, 5, 6],
    ["middle", -0.16, 9, 10],
    ["ring", 0.18, 13, 14],
    ["pinky", 0.48, 17, 18],
  ];
  for (const [name, offset, mcpIndex, pipIndex] of fingers) {
    points[mcpIndex] = at(offset * 0.5, 0);
    points[pipIndex] = at(offset * 0.8, -0.55);
    points[TIP[name]] = curl ? at(offset * 0.6, -0.15) : at(offset * 0.95, -1.2);
  }

  points[1] = at(-0.8, 0.15);
  points[2] = at(-1.0, -0.1);
  points[3] = at(-1.05, -0.35);
  points[TIP.thumb] = { x: points[TIP.index].x - pinch * s * 0.85, y: points[TIP.index].y };

  return points;
}

/** Run a scripted hand through the tracker and describe the events as strings. */
function run(frames) {
  const tracker = new GestureTracker();
  const events = [];
  for (const [landmarks, at] of frames) {
    for (const event of tracker.push(landmarks, at)) {
      events.push(
        event.kind === "swipe"
          ? `swipe:${event.direction}`
          : event.kind === "pinch"
            ? "pinch"
            : event.kind,
      );
    }
  }
  return events;
}

/* ------------------------------------------------------------------- shape */

test("an open hand is open, a fist is not, and neither depends on distance", () => {
  const open = handShape(hand());
  const fist = handShape(hand({ curl: 1 }));
  const far = handShape(hand({ scale: 0.6 }));
  assert.ok(open && fist && far);
  assert.equal(open.fingers, 4);
  assert.equal(open.open, true);
  assert.ok(fist.fingers <= 1);
  assert.equal(fist.open, false);
  assert.equal(far.open, true, "a hand across the desk reads the same");
});

test("a pinch is measured in palm widths, so distance does not change it", () => {
  const near = handShape(hand({ scale: 2.2, pinch: 0.4 }));
  const far = handShape(hand({ scale: 0.6, pinch: 0.4 }));
  assert.ok(near && far);
  assert.ok(Math.abs(near.pinch - far.pinch) < 1e-9, `${near.pinch} vs ${far.pinch}`);
  assert.ok(near.pinch < PINCH_GRIP, "a thumb on the index finger did not read as a grip");
});

/* ------------------------------------------------------------------- swipe */

test("an open hand sweeping sideways is one page turn, in that direction", () => {
  assert.deepEqual(
    run([
      [hand({ x: 0.3 }), 0],
      [hand({ x: 0.36 }), 100],
      [hand({ x: 0.46 }), 200],
      [hand({ x: 0.56 }), 300],
    ]),
    ["swipe:right"],
  );
  assert.deepEqual(
    run([
      [hand({ x: 0.7 }), 0],
      [hand({ x: 0.6 }), 110],
      [hand({ x: 0.44 }), 240],
    ]),
    ["swipe:left"],
  );
});

test("a fist and a slow drift turn nothing", () => {
  assert.deepEqual(
    run([
      [hand({ x: 0.3, curl: 1 }), 0],
      [hand({ x: 0.5, curl: 1 }), 120],
      [hand({ x: 0.7, curl: 1 }), 240],
    ]),
    [],
  );

  const drift = [];
  for (let i = 0; i <= 20; i += 1) drift.push([hand({ x: 0.25 + i * 0.02 }), i * 120]);
  assert.deepEqual(run(drift), []);
});

test("a second swipe inside the cooldown is ignored", () => {
  const events = run([
    [hand({ x: 0.2 }), 0],
    [hand({ x: 0.5 }), 140],
    [hand({ x: 0.2 }), 260],
    [hand({ x: 0.5 }), 380],
  ]);
  assert.equal(events.filter((event) => event.startsWith("swipe")).length, 1);
  assert.ok(SWIPE_COOLDOWN > 380, "the cooldown is what makes that true");
});

test("a pinch does not also turn the page", () => {
  const events = run([
    [hand({ x: 0.3, pinch: 0.3 }), 0],
    [hand({ x: 0.45, pinch: 0.3 }), 130],
    [hand({ x: 0.6, pinch: 0.3 }), 260],
  ]);
  assert.ok(events.every((event) => event === "pinch"), events.join(", "));
});

/* ------------------------------------------------------------------- pinch */

test("pinching zooms in, letting go returns to rest, and the curve is monotonic", () => {
  const closed = zoomForPinch(0.15);
  const open = zoomForPinch(0.85);
  assert.ok(closed > open, `closed ${closed} is not closer than open ${open}`);
  assert.ok(closed > 1.5, `closed zoom is only ${closed}`);
  assert.ok(Math.abs(open - 0.85) < 0.001, `open zoom is ${open}`);

  let previous = Infinity;
  for (let pinch = 0; pinch <= 1.2; pinch += 0.05) {
    const zoom = zoomForPinch(pinch);
    assert.ok(zoom <= previous + 1e-9, "the zoom curve is not monotonic");
    previous = zoom;
  }
});

test("a held grip reports a zoom every frame, and reports nothing once let go", () => {
  const tracker = new GestureTracker();
  assert.deepEqual(tracker.push(hand({ pinch: 0.3 }), 0).map((event) => event.kind), ["pinch"]);
  assert.deepEqual(tracker.push(hand({ pinch: 0.25 }), 40).map((event) => event.kind), ["pinch"]);
  const readout = tracker.readout;
  assert.ok(readout);
  assert.equal(readout.gripped, true);
  assert.deepEqual(tracker.push(hand({ pinch: 1.1 }), 80), []);
  assert.equal(tracker.readout?.gripped, false);
});

/* -------------------------------------------------------- the document it moves */

const VIEWPORT = 700; // the visible height of the guarded surface

test("a page is most of the viewport, and a document of three screens has four pages", () => {
  assert.equal(pageHeight(VIEWPORT), Math.round(VIEWPORT * 0.92));
  assert.equal(pageCount(pageHeight(VIEWPORT) * 3, VIEWPORT), 3);
  assert.equal(pageCount(0, VIEWPORT), 1, "an empty document is still one page");
});

test("a swipe turns exactly one page and stops at both ends", () => {
  const scrollHeight = pageHeight(VIEWPORT) * 4;
  const first = nextPageTop(0, VIEWPORT, scrollHeight, "left");
  assert.equal(first, pageHeight(VIEWPORT));
  assert.equal(pageIndex(first, VIEWPORT, scrollHeight), 1);

  const back = nextPageTop(first, VIEWPORT, scrollHeight, "right");
  assert.equal(back, 0);

  // At the top, going back does nothing. At the bottom, going on does nothing.
  assert.equal(nextPageTop(0, VIEWPORT, scrollHeight, "right"), 0);
  const last = nextPageTop(scrollHeight, VIEWPORT, scrollHeight, "left");
  assert.equal(pageIndex(last, VIEWPORT, scrollHeight), 3);
  assert.equal(nextPageTop(last, VIEWPORT, scrollHeight, "left"), last);
});

test("the last page never scrolls past what the document can show", () => {
  const scrollHeight = pageHeight(VIEWPORT) * 2 + 120; // a short final page
  const last = nextPageTop(scrollHeight, VIEWPORT, scrollHeight, "left");
  assert.ok(last <= scrollHeight - VIEWPORT, `${last} is past the end`);
});

test("zoom from a hand is clamped to what the viewer can render", () => {
  assert.equal(clampZoom(4), DOC_MAX_ZOOM);
  assert.equal(clampZoom(0.1), DOC_MIN_ZOOM);
  assert.equal(clampZoom(1.23), 1.23);
  assert.equal(clampZoom(Number.NaN), 1);
});

test("the gesture travels the width it claims to", () => {
  assert.ok(SWIPE_TRAVEL > 0.1 && SWIPE_TRAVEL < 0.25, `the swipe threshold is ${SWIPE_TRAVEL}`);
});
