/**
 * Gesture maths, checked against synthetic hands.
 *
 *     npm run test:gesture
 *
 * There is no camera in here and no MediaPipe: `handShape` and `GestureTracker`
 * take plain points, so the vocabulary can be tested by building hands that are
 * deliberately pinching, open, closed, far away, or moving.
 */
import test from "node:test";
import { GestureTracker, TIP, handShape, zoomForPinch } from "./gestures.ts";

const WRIST = 0;
const MIDDLE_MCP = 9;

/**
 * A hand, built to spec. `scale` is hand size in image widths (so 0.5 is a hand
 * twice as far from the lens), `pinch` is thumb-to-index in palm widths and
 * `curl` (0–1) closes the fingers.
 */
function hand({ x = 0.5, y = 0.5, scale = 1, pinch = 1.1, curl = 0 } = {}) {
  const s = 0.13 * scale;
  const at = (dx, dy) => ({ x: x + dx * s, y: y + dy * s });
  const points = new Array(21).fill(0).map(() => at(0, 0));

  points[WRIST] = at(0, 0.6);
  points[MIDDLE_MCP] = at(0, 0);

  // Four fingers, each a knuckle, a middle joint and a tip. `curl` folds the tip
  // back towards the knuckle, which is what a fist does.
  const fingers = [
    ["index", -0.5, 5, 6],
    ["middle", -0.16, 9, 10],
    ["ring", 0.18, 13, 14],
    ["pinky", 0.48, 17, 18],
  ];
  for (const [name, offset, mcpIndex, pipIndex] of fingers) {
    points[mcpIndex] = at(offset * 0.5, 0);
    points[pipIndex] = at(offset * 0.8, -0.55);
    points[TIP[name]] = curl
      ? at(offset * 0.6, -0.15)
      : at(offset * 0.95, -1.2);
  }

  // The thumb sits beside the index tip: `pinch` is exactly their distance.
  points[1] = at(-0.8, 0.15);
  points[2] = at(-1.0, -0.1);
  points[3] = at(-1.05, -0.35);
  points[TIP.thumb] = {
    x: points[TIP.index].x - pinch * s * 0.85,
    y: points[TIP.index].y,
  };

  return points;
}

/** Run a hand through the tracker over time and collect the events. */
function sweep(tracker, frames) {
  const events = [];
  for (const [landmarks, at] of frames) events.push(...tracker.push(landmarks, at));
  return events;
}

/* ------------------------------------------------------------------ shape */

test("a hand with the fingers out reads as open, a fist does not", () => {
  const open = handShape(hand({ curl: 0 }));
  const fist = handShape(hand({ curl: 1 }));
  if (!open || !fist) throw new Error("no shape");
  if (open.fingers !== 4) throw new Error(`open hand counted ${open.fingers} fingers`);
  if (!open.open) throw new Error("a flat hand is not open");
  if (fist.fingers > 1) throw new Error(`fist counted ${fist.fingers} fingers`);
  if (fist.open) throw new Error("a fist is open");
});

test("a hand far from the lens measures the same as a hand close to it", () => {
  const near = handShape(hand({ scale: 2.2, pinch: 0.5 }));
  const far = handShape(hand({ scale: 0.6, pinch: 0.5 }));
  if (!near || !far) throw new Error("no shape");
  if (Math.abs(near.pinch - far.pinch) > 1e-6) {
    throw new Error(`pinch depends on distance: ${near.pinch.toFixed(3)} vs ${far.pinch.toFixed(3)}`);
  }
  if (near.fingers !== far.fingers) throw new Error("finger count depends on distance");
  if (!(near.palm > far.palm * 3)) throw new Error("palm was not scaled");
});

test("missing or short landmark lists read as no hand", () => {
  if (handShape([]) !== null) throw new Error("an empty list is a hand");
  if (handShape(hand().slice(0, 12)) !== null) throw new Error("a half hand is a hand");
});

/* ------------------------------------------------------------------- zoom */

test("pinching zooms in, letting go returns to rest", () => {
  const closed = zoomForPinch(0.15);
  const open = zoomForPinch(0.85);
  if (!(closed > open)) throw new Error(`closed ${closed} is not closer than open ${open}`);
  if (closed > 1.7 || closed < 1.6) throw new Error(`closed zoom is ${closed}`);
  if (Math.abs(open - 0.9) > 0.001) throw new Error(`open zoom is ${open}`);
  // Monotonic: every step of opening the fingers zooms out a little.
  let previous = Infinity;
  for (let pinch = 0; pinch <= 1.2; pinch += 0.05) {
    const zoom = zoomForPinch(pinch);
    if (zoom > previous + 1e-9) throw new Error("zoom is not monotonic");
    previous = zoom;
  }
});

/* ------------------------------------------------------------------ swipe */

test("a quick open-hand swipe fires once, in the direction of travel", () => {
  const tracker = new GestureTracker();
  const events = sweep(tracker, [
    [hand({ x: 0.3 }), 0],
    [hand({ x: 0.36 }), 100],
    [hand({ x: 0.46 }), 200],
    [hand({ x: 0.56 }), 300],
  ]);
  const swipes = events.filter((event) => event.kind === "swipe");
  if (swipes.length !== 1) throw new Error(`${swipes.length} swipes`);
  if (swipes[0].direction !== "right") throw new Error(`swiped ${swipes[0].direction}`);
});

test("a swipe the other way goes the other way", () => {
  const tracker = new GestureTracker();
  const events = sweep(tracker, [
    [hand({ x: 0.7 }), 0],
    [hand({ x: 0.6 }), 110],
    [hand({ x: 0.44 }), 240],
  ]);
  const swipes = events.filter((event) => event.kind === "swipe");
  if (swipes.length !== 1) throw new Error(`${swipes.length} swipes`);
  if (swipes[0].direction !== "left") throw new Error(`swiped ${swipes[0].direction}`);
});

test("a slow drift is not a swipe", () => {
  const tracker = new GestureTracker();
  const frames = [];
  for (let i = 0; i <= 20; i += 1) frames.push([hand({ x: 0.25 + i * 0.02 }), i * 120]);
  const swipes = sweep(tracker, frames).filter((event) => event.kind === "swipe");
  if (swipes.length > 0) throw new Error(`${swipes.length} swipes from a drift`);
});

test("a fist travelling fast is not a swipe", () => {
  const tracker = new GestureTracker();
  const events = sweep(tracker, [
    [hand({ x: 0.3, curl: 1 }), 0],
    [hand({ x: 0.5, curl: 1 }), 120],
    [hand({ x: 0.7, curl: 1 }), 240],
  ]);
  if (events.some((event) => event.kind === "swipe")) throw new Error("a fist swiped");
});

test("moving straight up is not a swipe", () => {
  const tracker = new GestureTracker();
  const events = sweep(tracker, [
    [hand({ x: 0.5, y: 0.8 }), 0],
    [hand({ x: 0.51, y: 0.5 }), 120],
    [hand({ x: 0.5, y: 0.2 }), 240],
  ]);
  if (events.some((event) => event.kind === "swipe")) throw new Error("vertical drag swiped");
});

test("a second swipe inside the cooldown is ignored", () => {
  const tracker = new GestureTracker();
  const events = sweep(tracker, [
    [hand({ x: 0.2 }), 0],
    [hand({ x: 0.5 }), 140],
    [hand({ x: 0.2 }), 260],
    [hand({ x: 0.5 }), 380],
  ]);
  const swipes = events.filter((event) => event.kind === "swipe");
  if (swipes.length !== 1) throw new Error(`${swipes.length} swipes inside one cooldown`);
});

/* ------------------------------------------------------------------ pinch */

test("pinching reports a zoom the page can follow", () => {
  const tracker = new GestureTracker();
  const tight = sweep(tracker, [[hand({ pinch: 0.3 }), 0]]).filter((e) => e.kind === "pinch");
  const loose = sweep(tracker, [[hand({ pinch: 0.35 }), 20]]).filter((e) => e.kind === "pinch");
  if (tight.length !== 1 || loose.length !== 1) throw new Error("a pinch did not report");
  if (!(tight[0].zoom > 1.2)) throw new Error(`a closed pinch zoomed to ${tight[0].zoom}`);
  if (!(loose[0].zoom < tight[0].zoom)) throw new Error("opening the pinch did not zoom out");
});

test("a pinching hand does not also swipe", () => {
  const tracker = new GestureTracker();
  const events = sweep(tracker, [
    [hand({ x: 0.3, pinch: 0.3 }), 0],
    [hand({ x: 0.45, pinch: 0.3 }), 130],
    [hand({ x: 0.6, pinch: 0.3 }), 260],
  ]);
  if (events.some((event) => event.kind === "swipe")) throw new Error("a pinch swiped");
  if (!events.some((event) => event.kind === "pinch")) throw new Error("no pinch reported");
});

/* ------------------------------------------------------------------- lost */

test("a hand leaving the frame is reported once, after a beat", () => {
  const tracker = new GestureTracker();
  const first = tracker.push(hand(), 0);
  if (first.length !== 0) throw new Error("the first frame reported something");
  const early = tracker.push(null, 100);
  if (early.some((event) => event.kind === "lost")) throw new Error("lost the hand too eagerly");
  const late = tracker.push(null, 400);
  const lost = late.filter((event) => event.kind === "lost");
  if (lost.length !== 1) throw new Error(`${lost.length} lost events`);
  // And it does not keep firing while the frame stays empty.
  const again = tracker.push(null, 900);
  if (again.some((event) => event.kind === "lost")) throw new Error("lost fired twice");
});

/* ----------------------------------------------------------------- readout */

/** The same hand with only the named fingers left straight. */
function withFingers(landmarks, straight) {
  const copy = landmarks.map((point) => ({ ...point }));
  const joints = [
    ["index", 6],
    ["middle", 10],
    ["ring", 14],
    ["pinky", 18],
  ];
  for (const [name, pipIndex] of joints) {
    if (!straight.includes(name)) copy[TIP[name]] = { ...copy[pipIndex] };
  }
  return copy;
}

test("two straight fingers already read as open, one does not", () => {
  const peace = handShape(withFingers(hand(), ["index", "middle"]));
  const point = handShape(withFingers(hand(), ["index"]));
  if (!peace || !point) throw new Error("no shape");
  if (peace.fingers !== 2) throw new Error(`a peace sign counted ${peace.fingers}`);
  if (!peace.open) throw new Error("a peace sign is not open");
  if (point.open) throw new Error("a single finger counted as open");
});

test("the readout reports the numbers behind a gesture, then goes quiet", () => {
  const tracker = new GestureTracker();
  const first = hand({ x: 0.3 });
  tracker.push(first, 0);
  const readout = tracker.readout;
  const shape = handShape(first);
  if (!readout || !shape) throw new Error("no readout with a hand in the frame");
  if (Math.abs(readout.pinch - shape.pinch) > 1e-9) {
    throw new Error(`readout pinch ${readout.pinch} is not the measured ${shape.pinch}`);
  }
  if (!readout.open) throw new Error("an open hand is not open in the readout");

  tracker.push(hand({ x: 0.45 }), 100);
  const moved = tracker.readout;
  if (!moved) throw new Error("the readout vanished while the hand stayed");
  if (!(moved.travel > 0.1)) throw new Error(`travel ${moved.travel} after moving 0.15`);

  tracker.push(null, 200);
  if (tracker.readout) throw new Error("the readout outlived the hand");
});
