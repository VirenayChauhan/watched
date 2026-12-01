/**
 * All copy in one place.
 *
 * Everything here is about Watched as it actually behaves: faces are counted,
 * never identified; the shield lands in a few hundred milliseconds; the audit
 * trail is counts and timestamps, never pixels.
 */

export const BRAND = "Watched";

/**
 * The app this page is part of. Empty on purpose: the landing page is served at
 * the root of the same deployment as the guard console, so every calling to
 * action is a same-origin path. Pointing these at a hostname would break the
 * moment the site moves to a custom domain.
 */
export const APP_URL = "";
export const REPO_URL = "https://github.com/VirenayChauhan/watched";

export interface NavItem {
  label: string;
  href: string;
  external?: boolean;
}

export const NAV: NavItem[] = [
  { label: "How it works", href: "#how" },
  { label: "Live demo", href: `${APP_URL}/guard` },
  { label: "Room monitor", href: `${APP_URL}/room` },
  { label: "The desktop app", href: "#desktop" },
  { label: "Source", href: REPO_URL, external: true },
];

export const HEADLINE_LINES = [
  "A screen that blurs",
  "itself before anyone",
  "reads it.",
];

export const LEDE =
  "Your webcam counts the faces at your desk — never who they are. One more is enough for the payroll to disappear, and for the timeline to remember exactly when.";

export const MANIFESTO = {
  title: "It blanks in the time it takes to lean in.",
  body: "Roughly 300 milliseconds from a second face to a blurred document, measured on the frame that tripped it. The audit trail keeps the count, the policy and the clock — never the pixels.",
  cta: "Open the guard console",
  href: `${APP_URL}/guard`,
};

export const DESKTOP = {
  title: "A tab is the ceiling. So we shipped a window.",
  body: "The web build shields one browser tab. The desktop app covers the display: a frameless, always-on-top curtain per screen, kept out of screen recordings on macOS and Windows — with the same detection, policy and audit trail underneath.",
  cta: "Read the desktop notes",
  href: REPO_URL,
};

/** The honest limit, on the page, in the same voice as the docs. */
export const FOOTNOTE =
  "Phone cameras, mirrors and screenshots still see the screen. Watched is a speed bump with a receipt — not a vault.";

export const CTA_LIGHT = "Try it live";
export const CTA_LIGHT_HREF = `${APP_URL}/guard`;

export interface FloatingLabel {
  text: string;
  x: number;
  y: number;
  hot?: boolean;
}

/**
 * Instrument readouts scattered across the orb — the same numbers the console
 * shows: a face count, the policy, the shield state, the latency, and the one
 * that matters, the upload total.
 */
export const LABELS: FloatingLabel[] = [
  { text: "SESSION: 2WYMWC", x: 4.5, y: 9.5, hot: true },
  { text: "policy: balanced", x: 12, y: 21 },
  { text: "faces in frame: 1", x: 60, y: 30 },
  { text: "faces in frame: 2", x: 61.5, y: 32.5, hot: true },
  { text: "shield: engaged", x: 60.5, y: 40.5 },
  { text: "detect → blur: 94ms", x: 62, y: 62 },
  { text: "frames uploaded: 0", x: 62.5, y: 64.5 },
  { text: "camera: on-device", x: 22, y: 74 },
];
