import { useEffect } from "react";
import {
  BRAND,
  CTA_LIGHT,
  CTA_LIGHT_HREF,
  FOOTNOTE,
  HEADLINE_LINES,
  LABELS,
  LEDE,
  MANIFESTO,
  NAV,
} from "./content";
import { OrbCanvas } from "./OrbCanvas";
import { useScrollProgress } from "./useScrollProgress";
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

export default function App() {
  const scrolled = useScrollProgress();
  const { theme, toggle } = useTheme();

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

  return (
    <div className="site" data-scrolled={scrolled}>
      <OrbCanvas className="orb--stage" theme={theme} />
      <div className="aura" aria-hidden="true" />
      <div className="vignette" aria-hidden="true" />

      <header className="topbar">
        <div className="brand">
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
        </div>
      </header>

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
          <p className="footnote">{FOOTNOTE}</p>
        </section>
      </main>
    </div>
  );
}
