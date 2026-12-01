/**
 * Hand control, checked without a camera.
 *
 *     npm run test:hand
 *
 * Two jobs:
 *
 * 1. **Parity.** `src/lib/gestures.ts` is a copy of `landing/src/site/gestures.ts`
 *    — the landing page is a separate Vite build, so the two cannot import from
 *    each other. A copy that drifts is worse than no copy, so the same synthetic
 *    hands are run through both trackers here and the event streams must match
 *    exactly.
 * 2. **Meaning.** A swipe pages a dashboard by most of a screen and never off
 *    either end; the maths lives in `src/lib/pageSwipe.ts` so it can be tested
 *    like this at all.
 */
import test from "node:test";
import assert from "node:assert/strict";

import * as app from "../src/lib/gestures.ts";
import * as landing from "../landing/src/site/gestures.ts";
import { nextScrollTop } from "../src/lib/pageSwipe.ts";

const WRIST = 0;
const MIDDLE_MCP = 9;

/**
 * A hand, built to spec: `x`/`y` position, `scale` (distance from the lens),
 * and `curl` (0 open, 1 fist).
 */
function hand({ x = 0.5, y = 0.5, scale = 1, curl = 0 } = {}) {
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
    points[app.TIP[name]] = curl ? at(offset * 0.6, -0.15) : at(offset * 0.95, -1.2);
  }

  points[1] = at(-0.8, 0.15);
  points[2] = at(-1.0, -0.1);
  points[3] = at(-1.05, -0.35);
  points[app.TIP.thumb] = { x: points[app.TIP.index].x - 1.1 * s * 0.85, y: points[app.TIP.index].y };

  return points;
}

/** The scripted hands both trackers will be fed, in order. */
const SEQUENCE = [
  [hand({ x: 0.3, y: 0.5 }), 0],
  [hand({ x: 0.36, y: 0.51 }), 90],
  [hand({ x: 0.47, y: 0.5 }), 180],
  [hand({ x: 0.58, y: 0.49 }), 270],
  [hand({ x: 0.3, y: 0.5, curl: 1 }), 400],
  [hand({ x: 0.55, y: 0.5, curl: 1 }), 520],
  [null, 600],
  [null, 1000],
  [hand({ x: 0.75, y: 0.4 }), 1200],
  [hand({ x: 0.66, y: 0.41 }), 1320],
  [hand({ x: 0.5, y: 0.4 }), 1440],
  [hand({ x: 0.5, y: 0.4 }), 1500],
];

function run(module, frames) {
  const tracker = new module.GestureTracker();
  const events = [];
  for (const [landmarks, at] of frames) {
    for (const event of tracker.push(landmarks, at)) {
      events.push(event.kind === "swipe" ? `swipe:${event.direction}` : event.kind);
    }
  }
  return events;
}

test("the landing page and the app agree on every threshold", () => {
  assert.equal(app.SWIPE_TRAVEL, landing.SWIPE_TRAVEL);
  assert.equal(app.SWIPE_WINDOW, landing.SWIPE_WINDOW);
  assert.equal(app.SWIPE_COOLDOWN, landing.SWIPE_COOLDOWN);
  assert.deepEqual(app.TIP, landing.TIP);
});

test("the two trackers produce the same events for the same hands", () => {
  assert.deepEqual(run(app, SEQUENCE), run(landing, SEQUENCE));
});

test("the two trackers read the same shape from the same landmarks", () => {
  for (const landmarks of [hand(), hand({ curl: 1 }), hand({ scale: 2.2 }), hand({ scale: 0.6 })]) {
    const a = app.handShape(landmarks);
    const b = landing.handShape(landmarks);
    assert.ok(a && b, "no shape");
    assert.deepEqual(a, b);
  }
});

test("a quick open-hand sweep is one swipe, in the direction of travel", () => {
  const events = run(app, [
    [hand({ x: 0.3 }), 0],
    [hand({ x: 0.36 }), 100],
    [hand({ x: 0.46 }), 200],
    [hand({ x: 0.56 }), 300],
  ]);
  assert.deepEqual(events, ["swipe:right"]);
});

test("a sweep the other way is a swipe the other way", () => {
  const events = run(app, [
    [hand({ x: 0.7 }), 0],
    [hand({ x: 0.6 }), 110],
    [hand({ x: 0.44 }), 240],
  ]);
  assert.deepEqual(events, ["swipe:left"]);
});

test("a fist and a slow drift are not swipes", () => {
  assert.deepEqual(
    run(app, [
      [hand({ x: 0.3, curl: 1 }), 0],
      [hand({ x: 0.5, curl: 1 }), 120],
      [hand({ x: 0.7, curl: 1 }), 240],
    ]),
    [],
  );

  const drift = [];
  for (let i = 0; i <= 20; i += 1) drift.push([hand({ x: 0.25 + i * 0.02 }), i * 120]);
  assert.deepEqual(run(app, drift), []);
});

test("a hand leaving the frame is reported once, after a beat", () => {
  assert.deepEqual(run(app, [[hand(), 0], [null, 100]]), []);
  assert.deepEqual(run(app, [[hand(), 0], [null, 400], [null, 900]]), ["lost"]);
});

/* ------------------------------------------------------------ what it does */

const SCREEN = 800; // a viewport
const PAGE = 3000; // a dashboard three screens long

test("a swipe moves one screen and a bit less than two", () => {
  const down = nextScrollTop(0, SCREEN, "left", PAGE);
  assert.ok(down > SCREEN * 0.7 && down < SCREEN, `one swipe moved ${down}px`);
  const back = nextScrollTop(down, SCREEN, "right", PAGE);
  assert.equal(back, 0);
});

test("a swipe never leaves the page at either end", () => {
  assert.equal(nextScrollTop(0, SCREEN, "right", PAGE), 0);
  assert.equal(nextScrollTop(PAGE, SCREEN, "left", PAGE), PAGE);
  assert.equal(nextScrollTop(PAGE, SCREEN, "right", PAGE), PAGE - Math.round(SCREEN * 0.82));
});

test("a page shorter than the viewport cannot be scrolled by a swipe", () => {
  assert.equal(nextScrollTop(0, SCREEN, "left", 0), 0);
});

test("every swipe actually moves, even on a tiny viewport", () => {
  assert.ok(nextScrollTop(0, 1, "left", 10) > 0);
});
