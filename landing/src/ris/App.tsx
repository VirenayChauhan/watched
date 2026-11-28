import { useState } from "react";
import { BRAND, CTA_LIGHT, HEADLINE_LINES, LABELS, LEDE, MANIFESTO, NAV } from "./content";
import { OrbCanvas } from "./OrbCanvas";
import { useScrollProgress } from "./useScrollProgress";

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
  const [likes, setLikes] = useState(77);
  const [liked, setLiked] = useState(false);

  const toggleLike = () => {
    setLiked((was) => {
      setLikes((count) => count + (was ? -1 : 1));
      return !was;
    });
  };

  return (
    <div className="ris" data-scrolled={scrolled}>
      <OrbCanvas className="orb--stage" />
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
            <a key={item} href="#how">
              {item}
            </a>
          ))}
        </nav>

        <div className="actions">
          <a className="cta-light" href="#demo">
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
      </header>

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

        <section className="panel panel--manifesto" id="demo">
          <h2 className="manifesto-title">{MANIFESTO.title}</h2>
          <p className="manifesto-body">{MANIFESTO.body}</p>
          <a className="cta-blue" href="#demo">
            {MANIFESTO.cta}
          </a>
        </section>
      </main>
    </div>
  );
}
