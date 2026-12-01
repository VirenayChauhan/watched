import { useEffect, useState } from "react";
import {
  BRAND,
  CTA_LIGHT,
  CTA_LIGHT_HREF,
  DESKTOP,
  FOOTNOTE,
  HEADLINE_LINES,
  LABELS,
  LEDE,
  MANIFESTO,
  NAV,
} from "./content";
import { OrbCanvas } from "./OrbCanvas";
import { useScrollProgress } from "./useScrollProgress";
import { useHandControl } from "./useHandControl";
import { PINCH_GRIP, SWIPE_TRAVEL } from "./gestures";
import { useTheme } from "./useTheme";

function ArrowLeft() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M9.5 2.5 4 8l5.5 5.5M4 8h8"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Sun() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="3.1" stroke="currentColor" strokeWidth="1.3" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
        <line
          key={angle}
          x1={8 + Math.cos((angle * Math.PI) / 180) * 5.4}
          y1={8 + Math.sin((angle * Math.PI) / 180) * 5.4}
          x2={8 + Math.cos((angle * Math.PI) / 180) * 7.1}
          y2={8 + Math.sin((angle * Math.PI) / 180) * 7.1}
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}

function Moon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M13 10.2A5.6 5.6 0 0 1 5.8 3a5.6 5.6 0 1 0 7.2 7.2Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Hand() {
  return (
    <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M6.4 8.6V4.9a1.15 1.15 0 0 1 2.3 0v3.5m0 0V3.6a1.15 1.15 0 0 1 2.3 0v4.8m0 0V4.6a1.15 1.15 0 0 1 2.3 0v5.2m0 0V7.1a1.15 1.15 0 0 1 2.3 0v5.2c0 2.9-2.1 5.1-5 5.1-2.4 0-4-1.3-5.2-3.4L4 11.6a1.2 1.2 0 0 1 2-1.3l.4.6"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M8 13.4 2.9 8.5a3 3 0 0 1 4.3-4.2L8 5l.8-.7a3 3 0 0 1 4.3 4.2L8 13.4Z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function App() {
  const scrolled = useScrollProgress();
  const { theme, toggle } = useTheme();
  const [note, setNote] = useState("");

  // A swipe moves one screen at a time — the hero, then each panel — the same
  // way the scroll does, so a gesture never lands somewhere the page cannot
  // otherwise go.
  const move = (direction: "left" | "right") => {
    const stops = [0];
    for (const panel of Array.from(document.querySelectorAll<HTMLElement>("main .panel"))) {
      stops.push(panel.getBoundingClientRect().top + window.scrollY);
    }
    const here = window.scrollY + 8;
    let index = 0;
    stops.forEach((top, i) => {
      if (here >= top - 8) index = i;
    });
    const next = Math.min(stops.length - 1, Math.max(0, index + (direction === "left" ? 1 : -1)));
    window.scrollTo({ top: stops[next], behavior: "smooth" });
  };

  const hand = useHandControl({
    onSwipe: move,
    onGesture: setNote,
  });

  // Arrow keys are the gesture's keyboard twin, and the reason the pager buttons
  // below exist: every way of moving between screens is the same `move()`.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /input|textarea|select/i.test(target.tagName)) return;
      if (event.key === "ArrowRight") move("left");
      else if (event.key === "ArrowLeft") move("right");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // A recognised gesture shows for a moment and then the status line goes back
  // to saying what the hands can do.
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(""), 1800);
    return () => window.clearTimeout(timer);
  }, [note]);
  // A gesture nobody can see is a gesture nobody can learn: the coach shows the
  // motion, the meter fills as the palm travels, and "show me" performs one swipe.
  // It disappears once a swipe has actually fired, or when it is dismissed.
  const [coach, setCoach] = useState(() => {
    try {
      return localStorage.getItem("watched:hand-coach") !== "dismissed";
    } catch {
      return true;
    }
  });
  const closeCoach = () => {
    setCoach(false);
    try {
      localStorage.setItem("watched:hand-coach", "dismissed");
    } catch {
      /* private mode, storage disabled — the coach just comes back next time */
    }
  };
  const showMe = () => {
    setNote("→ next screen");
    move("left");
  };

  // The live numbers behind the gestures, so a swipe that does not fire can be
  // read off the screen instead of guessed at. Thresholds come from gestures.ts.
  const { metrics } = hand;
  const readout =
    metrics.hand && metrics.grip !== null
      ? `${metrics.fps} fps · pinch ${metrics.grip.toFixed(2)} < ${PINCH_GRIP} · swipe ${metrics.travel.toFixed(2)} ≥ ${SWIPE_TRAVEL}`
      : metrics.stalls > 0
        ? `${metrics.fps} fps · ${metrics.stalls} stalled frame${metrics.stalls === 1 ? "" : "s"}`
        : metrics.errors > 0
          ? `${metrics.fps} fps · ${metrics.errors} failed frame${metrics.errors === 1 ? "" : "s"}`
          : `${metrics.fps} fps · no hand in frame`;

  const [likes, setLikes] = useState(77);
  const [liked, setLiked] = useState(false);

  const toggleLike = () => {
    setLiked((was) => {
      setLikes((count) => count + (was ? -1 : 1));
      return !was;
    });
  };

  return (
    <div className="site" data-scrolled={scrolled}>
      <OrbCanvas className="orb--stage" theme={theme} zoom={hand.zoom} />
      <div className="aura" aria-hidden="true" />
      <div className="vignette" aria-hidden="true" />

      <header className="topbar">
        <div className="brand">
          <button className="back" type="button" aria-label="Back">
            <ArrowLeft />
          </button>
          <span className="wordmark">{BRAND}</span>
        </div>

        <nav className="nav" aria-label="Primary">
          {NAV.map((item) => (
            <a
              key={item.label}
              href={item.href}
              {...(item.external ? { target: "_blank", rel: "noreferrer noopener" } : {})}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="tools">
          <div className="actions">
            <a
              className="cta-light"
              href={CTA_LIGHT_HREF}
              target="_blank"
              rel="noreferrer noopener"
            >
              {CTA_LIGHT}
            </a>
            <button
              className="like"
              type="button"
              onClick={toggleLike}
              aria-pressed={liked}
              aria-label={`${likes} people saved this`}
            >
              <span className="like-count">{likes}</span>
              <Heart filled={liked} />
            </button>
          </div>

          <button
            className="theme"
            type="button"
            onClick={(event) => toggle({ x: event.clientX, y: event.clientY })}
            aria-label={theme === "dark" ? "Switch to the light theme" : "Switch to the dark theme"}
            aria-pressed={theme === "light"}
            title={theme === "dark" ? "Light" : "Dark"}
          >
            {theme === "dark" ? <Sun /> : <Moon />}
          </button>

          <button
            className={`hand${hand.enabled ? " hand--on" : ""}`}
            type="button"
            onClick={hand.toggle}
            aria-pressed={hand.enabled}
            aria-label={hand.enabled ? "Turn hand control off" : "Turn hand control on"}
            title="Hand control"
          >
            <Hand />
          </button>
        </div>
      </header>

      <div
        className={`hand-hud${hand.status === "off" ? " hand-hud--off" : ""}`}
        role="status"
        aria-live="polite"
      >
        <div className="hand-view" ref={hand.stageRef} aria-hidden="true" />
        <div className="hand-hud-text">
          <span className="hand-hud-line">
            <span
              className={`hand-dot${hand.status === "watching" ? " hand-dot--live" : ""}`}
              aria-hidden="true"
            />
            {hand.status === "watching" ? "hands · on device" : "hand control"}
          </span>
          <span className="hand-hud-detail">{note || hand.message}</span>
          {hand.enabled && <span className="hand-readout">{readout}</span>}
        </div>

        {coach && !hand.swiped && (
        <aside className="hand-coach" aria-label="How to swipe">
                  <div className="coach-track" aria-hidden="true">
                    <span className="coach-arrow coach-arrow--left">←</span>
                    <span className="coach-hand">
                      <Hand />
                    </span>
                    <span className="coach-arrow coach-arrow--right">→</span>
                  </div>

                  <p className="coach-line">
                    open palm · sweep it sideways
                  </p>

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
                      <button type="button" className="coach-show" onClick={showMe}>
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
                </aside>
        )}
      </div>

      <nav className="pager" aria-label="Move between screens">
        <button type="button" onClick={() => move("right")} aria-label="Previous screen">
          <ArrowLeft />
        </button>
        <button type="button" className="pager-next" onClick={() => move("left")} aria-label="Next screen">
          <ArrowLeft />
        </button>
      </nav>

      <div className="labels" aria-hidden="true">
        {LABELS.map((label) => (
          <span
            key={label.text}
            className={`label${label.hot ? " label--hot" : ""}`}
            style={{ left: `${label.x}%`, top: `${label.y}%` }}
          >
            {label.text}
          </span>
        ))}
      </div>

      <h1 className="headline">
        {HEADLINE_LINES.map((line) => (
          <span key={line} className="headline-line">
            {line}
          </span>
        ))}
      </h1>

      <main>
        <section className="panel panel--lede" id="how">
          <p className="lede">{LEDE}</p>
          <span className="scroll-cue" aria-hidden="true">
            scroll
          </span>
        </section>

        <section className="panel panel--manifesto" id="speed">
          <h2 className="manifesto-title">{MANIFESTO.title}</h2>
          <p className="manifesto-body">{MANIFESTO.body}</p>
          <a
            className="cta-blue"
            href={MANIFESTO.href}
            target="_blank"
            rel="noreferrer noopener"
          >
            {MANIFESTO.cta}
          </a>
        </section>

        <section className="panel panel--desktop" id="desktop">
          <h2 className="manifesto-title">{DESKTOP.title}</h2>
          <p className="manifesto-body">{DESKTOP.body}</p>
          <a
            className="cta-blue cta-blue--quiet"
            href={DESKTOP.href}
            target="_blank"
            rel="noreferrer noopener"
          >
            {DESKTOP.cta}
          </a>
          <p className="footnote">{FOOTNOTE}</p>
        </section>
      </main>
    </div>
  );
}
