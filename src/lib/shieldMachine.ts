import type { ShieldPolicy, ShieldState } from "@/lib/types";

/**
 * The whole protective logic of the product, in one pure function.
 *
 * Engage fast (any frame that hits the trigger threshold), release slow (the room
 * has to stay calm for `holdMs`) so the blur doesn't strobe when a face wobbles
 * in and out of the detector.
 */

export interface MachineState {
  shield: ShieldState;
  /** performance.now() when the room first looked calm while shielded. */
  calmSince: number | null;
}

export const initialMachine: MachineState = { shield: "clear", calmSince: null };

export interface StepResult {
  state: MachineState;
  transition: "engage" | "release" | null;
  reason: string | null;
}

export function stepShield(
  state: MachineState,
  faces: number,
  now: number,
  policy: ShieldPolicy,
): StepResult {
  if (state.shield === "clear") {
    if (faces >= policy.triggerAt) {
      return {
        state: { shield: "shielded", calmSince: null },
        transition: "engage",
        reason:
          policy.triggerAt === 1
            ? "A face entered the frame (strict policy)"
            : faces === 1
              ? "A face entered the frame"
              : `${faces} faces in frame`,
      };
    }
    return { state: { shield: "clear", calmSince: null }, transition: null, reason: null };
  }

  // Shielded: only lift once the room has been calm long enough.
  if (faces <= policy.releaseAt) {
    const calmSince = state.calmSince ?? now;
    if (now - calmSince >= policy.holdMs) {
      return {
        state: { shield: "clear", calmSince: null },
        transition: "release",
        reason: "Room calm — shield released",
      };
    }
    return { state: { shield: "shielded", calmSince }, transition: null, reason: null };
  }

  return { state: { shield: "shielded", calmSince: null }, transition: null, reason: null };
}
