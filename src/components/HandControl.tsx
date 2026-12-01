"use client";

import { useCallback, useState } from "react";
import { useHandGestures } from "@/hooks/useHandGestures";
import { pageBy } from "@/lib/pageSwipe";
import { SWIPE_TRAVEL } from "@/lib/gestures";
import { Hand } from "@/components/icons";

/**
 * Hand control for the app's screens, in one component: a button to turn it on,
 * the self-view that proves the model has found your hand, and the coach that
 * shows the gesture instead of describing it.
 *
 * The behaviour itself is the caller's: this only reports "swipe left" and
 * "swipe right", so the landing page can move between stops and a room can page
 * the dashboard without either of them knowing how a webcam works.
 *
 * Off by default, always: a camera that starts on its own is not a feature.
 */
export function HandControl({
  // A function prop cannot cross from a server component into this one, so the
  // default behaviour lives here rather than in the page: a swipe pages whatever
  // document it is on. A client parent can still pass its own handler.
  onSwipe = pageBy,
  hint = "swipe to move through the page",
}: {
  onSwipe?: (direction: "left" | "right") => void;
  hint?: string;
}) {
  const [note, setNote] = useState("");
  const hand = useHandGestures({
    onSwipe: (direction) => {
      setNote(direction === "left" ? "→ next" : "← back");
      window.setTimeout(() => setNote(""), 1400);
      onSwipe(direction);
    },
    onGesture: (label) => setNote(label),
  });

  // The coach: shown until a swipe has actually landed, or until it is dismissed.
  const [coach, setCoach] = useState(() => {
    try {
      return localStorage.getItem("watched:hand-coach") !== "dismissed";
    } catch {
      return true;
    }
  });
  const closeCoach = useCallback(() => {
    setCoach(false);
    try {
      localStorage.setItem("watched:hand-coach", "dismissed");
    } catch {
      /* private mode, storage disabled — the coach just comes back next time */
    }
  }, []);

  const { metrics } = hand;
  const readout = metrics.hand
    ? `${metrics.fps} fps · ${metrics.open ? "open" : "closed"} · swipe ${metrics.travel.toFixed(2)} / ${SWIPE_TRAVEL}`
    : metrics.stalls > 0
      ? `${metrics.fps} fps · ${metrics.stalls} stalled frame${metrics.stalls === 1 ? "" : "s"}`
      : `${metrics.fps} fps · no hand in frame`;

  return (
    <>
      <button
        className={`hand-toggle${hand.enabled ? " hand-toggle--on" : ""}`}
        type="button"
        onClick={hand.toggle}
        aria-pressed={hand.enabled}
        aria-label={hand.enabled ? "Turn hand control off" : "Turn hand control on"}
        title="Hand control"
      >
        <Hand />
        <span>{hand.enabled ? "hands on" : "hands"}</span>
      </button>

      <div
        className={`hand-hud${hand.status === "off" ? " hand-hud--off" : ""}`}
        // Hidden but still mounted, so the camera has somewhere to paint the
        // moment it starts. The card has buttons, though, and an invisible
        // button is a keyboard trap — so nothing focusable lives in here while
        // it is off, and the whole thing is out of the accessibility tree.
        aria-hidden={hand.status === "off"}
        aria-live="polite"
      >
        <div className="hand-view" ref={hand.stageRef} />
        <div className="hand-hud-text">
          <span className="hand-hud-line">
            <span
              className={`hand-dot${hand.status === "watching" ? " hand-dot--live" : ""}`}
              aria-hidden="true"
            />
            {hand.status === "watching" ? "hands · on device" : "hand control"}
          </span>
          <span className="hand-hud-detail">{note || hand.message || hint}</span>
          {hand.enabled ? <span className="hand-readout">{readout}</span> : null}
        </div>

        {hand.status !== "off" && coach && !hand.swiped && (
          <div className="hand-coach">
            <div className="coach-track" aria-hidden="true">
              <span className="coach-arrow coach-arrow--left">←</span>
              <span className="coach-hand">
                <Hand />
              </span>
              <span className="coach-arrow coach-arrow--right">→</span>
            </div>
            <p className="coach-line">open palm · sweep it sideways</p>
            <div className="coach-meter" aria-hidden="true">
              <span
                className="coach-bar"
                style={{ width: `${Math.min(1, metrics.travel / SWIPE_TRAVEL) * 100}%` }}
              />
            </div>
            <div className="coach-foot">
              <span className="coach-figure">
                swipe {metrics.travel.toFixed(2)} / {SWIPE_TRAVEL}
              </span>
              <span className="coach-actions">
                <button
                  type="button"
                  onClick={() => {
                    setNote("→ next");
                    onSwipe("left");
                  }}
                >
                  show me
                </button>
                <button
                  type="button"
                  className="coach-close"
                  onClick={closeCoach}
                  aria-label="Hide the swipe guide"
                >
                  ×
                </button>
              </span>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
