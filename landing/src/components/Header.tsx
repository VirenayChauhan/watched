import { LOGO, NAV_LINKS } from "../data";
import { PillButton } from "./PillButton";

export function Header() {
  return (
    <header className="header">
      <div className="header-left">
        <a className="logo" href="#top" aria-label="Marketeam home">
          <img src={LOGO} alt="Marketeam" height={32} />
        </a>

        <nav className="nav" aria-label="Primary">
          {NAV_LINKS.map((link) => (
            <a key={link.label} className="nav-link" href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
      </div>

      <div className="header-right">
        <a className="login-link" href="#login">
          Log In
        </a>
        <PillButton href="#join">Join Now</PillButton>
      </div>
    </header>
  );
}
