import { HEADING, HEADING_DARK_CHARS } from "../data";
import { useTypewriter } from "../hooks/useTypewriter";
import { ChevronIcon, PillButton } from "./PillButton";

function CursorPointer() {
  return (
    <svg width={20} height={24} viewBox="0 0 20 24" fill="none" aria-hidden="true">
      <path
        d="M2 1.6 18 12l-6.6 1.5 3.4 7.1-3.2 1.4-3.3-7.2L4 19.6 2 1.6Z"
        fill="#A068FF"
        stroke="#ffffff"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function HeroLeft() {
  const { typed, typing } = useTypewriter(HEADING, { speed: 35, delay: 400 });

  const dark = typed.slice(0, HEADING_DARK_CHARS);
  const light = typed.slice(HEADING_DARK_CHARS);

  return (
    <div className="hero-left">
      <h1 className="hero-heading">
        <span className="ink-dark">{dark}</span>
        <span className="ink-light">{light}</span>
        {typing ? <span className="caret" aria-hidden="true" /> : null}
      </h1>

      <div className="project-btn">
        <PillButton href="#start-project" variant="project" icon={<ChevronIcon />}>
          Start Project
        </PillButton>
      </div>

      <div className="collab-cursor" aria-hidden="true">
        <CursorPointer />
        <span className="collab-name">David</span>
      </div>
    </div>
  );
}
