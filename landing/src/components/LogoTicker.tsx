import type { CSSProperties } from "react";
import { PARTNER_LOGOS, TICKER_COPIES } from "../data";

export function LogoTicker() {
  const copies = Array.from({ length: TICKER_COPIES }, (_, copy) => copy);

  return (
    <section className="ticker-section" aria-label="Trusted by">
      <div className="ticker-mask">
        <div className="ticker-track" style={{ "--ticker-duration": "20s" } as CSSProperties}>
          {copies.map((copy) => (
            <div className="ticker-group" key={copy} aria-hidden={copy > 0}>
              {PARTNER_LOGOS.map((logo, index) => (
                <img
                  key={`${copy}-${index}`}
                  className="ticker-logo"
                  src={logo}
                  alt={copy === 0 ? `Partner ${index + 1}` : ""}
                  loading="lazy"
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
