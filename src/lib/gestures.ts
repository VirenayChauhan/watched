/**
 * Turning 21 hand landmarks into one thing a page can act on: a swipe.
 *
 * This is the app's copy of `landing/src/site/gestures.ts`. The landing page is a
 * separate Vite build with its own tsconfig, so it cannot import from here and
 * vice versa — the two files are kept identical by
 * `scripts/gestures.test.mjs`, which runs the same synthetic hands through both
 * trackers and fails if their events or thresholds differ.
 *
 * No DOM, no MediaPipe import — plain {x, y} points in, events out, so the whole
 * vocabulary is testable in Node. The video plumbing is in
 * `src/hooks/useHandGestures.ts`.
 */

export type Landmark = { x: number; y: number; z?: number };

/** Landmark indices in MediaPipe's hand model. */
export const TIP = { thumb: 4, index: 8, middle: 12, ring: 16, pinky: 20 } as const;
const PIP = { index: 6, middle: 10, ring: 14, pinky: 18 };
const WRIST = 0;
const MIDDLE_MCP = 9;

export type HandShape = {
  /** Wrist to middle knuckle: the unit everything else is measured in, so a
   *  hand at arm's length and a hand near the lens behave the same. */
  palm: number;
  /** How many of the four fingers are out straight. */
  fingers: number;
  /** Palm open enough to read as a deliberate gesture. */
  open: boolean;
  /** Centre of the hand, in image space (0–1). */
  x: number;
  y: number;
};

const distance = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y);

/** Everything the recogniser needs, in units that do not depend on hand size. */
export function handShape(landmarks: Landmark[]): HandShape | null {
  if (!landmarks || landmarks.length < 21) return null;
  const wrist = landmarks[WRIST];
  const palm = distance(wrist, landmarks[MIDDLE_MCP]);
  if (!(palm > 1e-6)) return null;

  let fingers = 0;
  for (const finger of ["index", "middle", "ring", "pinky"] as const) {
    const tip = distance(wrist, landmarks[TIP[finger]]);
    const pip = distance(wrist, landmarks[PIP[finger]]);
    // A straight finger reaches a quarter further from the wrist than its own
    // middle joint; a curled one does not.
    if (tip > pip * 1.22) fingers += 1;
  }

  return {
    palm,
    fingers,
    // Two straight fingers is enough: a peace sign reads as intent, and asking
    // for three loses people who swipe with a relaxed hand.
    open: fingers >= 2,
    x: (wrist.x + landmarks[MIDDLE_MCP].x) / 2,
    y: (wrist.y + landmarks[MIDDLE_MCP].y) / 2,
  };
}

export type HandEvent =
  | { kind: "swipe"; direction: "left" | "right"; at: number }
  | { kind: "lost"; at: number };

/** Palm travel that counts as a swipe, in image widths, and how fast. */
export const SWIPE_TRAVEL = 0.15;
export const SWIPE_WINDOW = 550;
export const SWIPE_COOLDOWN = 700;

/** How long a swipe stays armed after the hand appears. */
const ARM_DELAY = 150;

type Sample = { at: number; x: number; y: number; open: boolean };

/** What the tracker saw on the last frame, for the on-screen readout. */
export type HandReadout = {
  fingers: number;
  open: boolean;
  /** Palm travel across the swipe window, in image widths. */
  travel: number;
};

/**
 * The state machine. Feed it one sample per frame (null when no hand is in
 * view) and it returns whatever that frame means: a swipe, or nothing.
 */
export class GestureTracker {
  private samples: Sample[] = [];
  private lastSwipe = -Infinity;
  private lastSeen = -Infinity;
  private lastShape: HandShape | null = null;

  /**
   * The last frame in plain numbers: what the hand was doing, and how far it had
   * travelled. The page prints these so a swipe that does not fire can be
   * diagnosed instead of guessed at. Null once the hand has left.
   */
  get readout(): HandReadout | null {
    const shape = this.lastShape;
    if (!shape) return null;
    const oldest = this.samples[0];
    const travel = oldest ? Math.abs(shape.x - oldest.x) : 0;
    return {
      fingers: shape.fingers,
      open: shape.open,
      travel,
    };
  }

  push(landmarks: Landmark[] | null, at: number): HandEvent[] {
    const shape = landmarks ? handShape(landmarks) : null;

    if (!shape) {
      this.lastShape = null;
      this.samples = [];
      if (at - this.lastSeen < 250) return [];
      if (this.lastSeen === -Infinity) return [];
      this.lastSeen = -Infinity;
      return [{ kind: "lost", at }];
    }

    this.lastSeen = at;
    this.lastShape = shape;
    this.samples.push({ at, x: shape.x, y: shape.y, open: shape.open });
    // Keep a window a little longer than the swipe test looks at.
    this.samples = this.samples.filter((sample) => at - sample.at <= SWIPE_WINDOW + 200);

    // Swipe: only with an open palm, only fast enough, and only once.
    if (shape.open && at - this.lastSwipe > SWIPE_COOLDOWN) {
      const oldest = this.samples.find((sample) => at - sample.at <= SWIPE_WINDOW);
      if (oldest && at - oldest.at > ARM_DELAY) {
        const travelled = shape.x - oldest.x;
        const moving = Math.abs(travelled) > SWIPE_TRAVEL;
        const straight = Math.abs(shape.y - oldest.y) < Math.abs(travelled) * 0.9;
        if (moving && straight) {
          this.lastSwipe = at;
          this.samples = [];
          return [{ kind: "swipe", direction: travelled > 0 ? "right" : "left", at }];
        }
      }
    }

    return [];
  }
}
