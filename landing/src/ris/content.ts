/** All copy in one place — swap the strings and the page is about something else. */

export const BRAND = "RIS";

export const NAV = ["How it works", "Use cases", "Insights", "Field notes", "Company"];

export const HEADLINE_LINES = [
  "Defense that adapts",
  "faster than exploits can",
  "surface.",
];

export const LEDE =
  "Continuously locating, proving, and closing reachable weaknesses across your cloud estate, applications, and third-party dependency chains.";

export const MANIFESTO = {
  title: "Fix the flaws an attacker would use.",
  body: "We prove which weaknesses are reachable autonomously, at scale, before attacks.",
  cta: "Book a demo",
};

export const CTA_LIGHT = "Book a demo";

export interface FloatingLabel {
  text: string;
  x: number;
  y: number;
  hot?: boolean;
}

/**
 * Instrument readouts scattered across the orb. Purely atmospheric, so they are
 * aria-hidden and fade out once the page starts moving.
 */
export const LABELS: FloatingLabel[] = [
  { text: "MODE: ROAM: 1dhv=0P", x: 4.5, y: 9.5, hot: true },
  { text: "banner: 1d4f", x: 12, y: 21 },
  { text: "node: radius fn=", x: 60, y: 30 },
  { text: "icmp open", x: 61.5, y: 32.5, hot: true },
  { text: "reachable", x: 60.5, y: 40.5 },
  { text: "hash: [0-9a-f]{8}", x: 62, y: 62 },
  { text: "deps: [^;]{3,}", x: 62.5, y: 64.5 },
  { text: "regex: (a+)+$", x: 22, y: 74 },
];
