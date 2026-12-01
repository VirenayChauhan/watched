"use client";

import { useCallback, useState, type RefObject } from "react";
import { useHandGestures } from "@/hooks/useHandGestures";
import { SWIPE_TRAVEL } from "@/lib/gestures";
import { Hand } from "@/components/icons";

/**
 * Hand control in one component: a button to turn it on, the readout that says
 * whether the model has found your hand, and the coach that shows the gesture
 * instead of describing it.
 *
 * The behaviour is the caller's: this only reports "swipe left", "swipe right"
 * and a pinch's zoom. Two shapes:
 *
 * - **full** — a self-view tile, for a page with no camera of its own.
 * - **compact** — one bar, no self-view, for a screen that already shows the
 *   camera and is dense enough that a 152px tile would be in the way. Pass
 *   `source` so it reads frames from that camera instead of opening a second one.
 *
 * Off by default, always: a camera that starts on its own is not a feature.
 */
export function HandControl({
  onSwipe,
  onZoom,
  hint = "swipe to turn the page · pinch to zoom",
  source,
  compact = false,
}: {
  onSwipe: (direction: "left" | "right") => void;
  onZoom?: (zoom: number) => void;
  hint?: string;
  source?: RefObject<HTMLVideoElement | null>;
  compact?: boolean;
}) {
  const [note, setNote] = useState("");
  const hand = useHandGestures({
    source,
    onZoom,
    onSwipe: (direction) => {
      setNote(direction === "left" ? "→ next page" : "← previous page");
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
    ? `${metrics.fps} fps · ${metrics.gripped ? "pinch" : metrics.open ? "open" : "closed"} · swipe ${metrics.travel.toFixed(2)} / ${SWIPE_TRAVEL}`
    : metrics.stalls > 0
      ? `${metrics.fps} fps · ${metrics.stalls} stalled frame${metrics.stalls === 1 ? "" : "s"}`
      : `${metrics.fps} fps · no hand in frame`;
  const detail = note || hand.message || hint;
  const showCoach = hand.status !== "off" && coach && !hand.swiped;

  const coachCard = (
    <div className="hand-coach">
      <div className="coach-track" aria-hidden="true">
        <span className="coach-arrow coach-arrow--left">←</span>
        <span className="coach-hand">
          <Hand />
        </span>
        <span className="coach-arrow coach-arrow--right">→</span>
      </div>
      <p className="coach-line">open palm · sweep to turn the page</p>
      <p className="coach-line coach-line--quiet">thumb and index together · pinch to zoom</p>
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
              setNote("→ next page");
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
  );

  const label = hand.enabled ? "hands on" : "hands";

  if (compact) {
    return (
      <div className="hand-bar">
        {showCoach ? coachCard : null}
        <div className="hand-bar-row">
          <button
            className={`hand-bar-toggle${hand.enabled ? " hand-bar-toggle--on" : ""}`}
            type="button"
            onClick={hand.toggle}
            aria-pressed={hand.enabled}
            aria-label={hand.enabled ? "Turn hand control off" : "Turn hand control on"}
            title="Hand control"
          >
            <Hand />
            <span>{label}</span>
          </button>
          {hand.status !== "off" ? (
            <div className="hand-bar-text" aria-live="polite">
              <span className="hand-hud-detail">{detail}</span>
              {hand.enabled ? <span className="hand-readout">{readout}</span> : null}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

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
        <span>{label}</span>
      </button>

      <div
        className={`hand-hud${hand.status === "off" ? " hand-hud--off" : ""}`}
        // Hidden but still mounted, so the camera has somewhere to paint the
        // moment it starts. The card has buttons, though, and an invisible
        // button is a keyboard trap — so nothing focusable lives in here while
        // it is off, and the whole thing is out of the accessibility tree.
        aria-hidden={hand.status === "off"}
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
          <span className="hand-hud-detail">{detail}</span>
          {hand.enabled ? <span className="hand-readout">{readout}</span> : null}
        </div>

        {showCoach ? coachCard : null}
      </div>
    </>
  );
}
