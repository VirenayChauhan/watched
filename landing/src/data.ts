const ASSET = "https://polo-pecan-73837341.figma.site/_assets/v11";

export const BACKGROUND_IMAGE =
  "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20260624_111401_56af5012-2263-45d3-849a-8688084d7c2a.png&w=1280&q=85";

export const LOGO = `${ASSET}/17ae538989a509947a8de3892c644664895e69b1.png`;

export const HEADING =
  "Unlock Top Marketing Talent You Thought Was Out of Reach — Now Just One Click Away!";

/**
 * Characters that render in black. The heading crosses the light part of the
 * background image into the dark part, so the colour switch is fixed by the
 * design rather than computed.
 */
export const HEADING_DARK_CHARS = 67;

export interface NavLink {
  label: string;
  href: string;
}

export const NAV_LINKS: NavLink[] = [
  { label: "Your Team", href: "#your-team" },
  { label: "Solutions", href: "#solutions" },
  { label: "Blog", href: "#blog" },
  { label: "Pricing", href: "#pricing" },
];

export type Glow = "purple" | "yellow" | "pink" | "blue" | "orange";

export interface OrbitSpec {
  /** 1 is the innermost ring. */
  id: 1 | 2 | 3 | 4;
  size: number;
  duration: number;
  direction: "left" | "right";
}

export const ORBITS: OrbitSpec[] = [
  { id: 1, size: 353, duration: 30, direction: "left" },
  { id: 2, size: 501, duration: 40, direction: "right" },
  { id: 3, size: 649, duration: 50, direction: "right" },
  { id: 4, size: 797, duration: 60, direction: "left" },
];

export interface AvatarSpec {
  src: string;
  orbit: OrbitSpec["id"];
  angle: number;
  radius: number;
  size: number;
  shape: "round" | "square";
  glow: Glow;
  delay: number;
}

export const AVATARS: AvatarSpec[] = [
  { src: `${ASSET}/aa51718fb3af3637e6d666b6543fc27a175fada6.png`, orbit: 1, angle: 270, radius: 177, size: 58, shape: "square", glow: "purple", delay: 0.6 },
  { src: `${ASSET}/ca755f7f93c1126fb8bdbf99ab364a33aa9ab272.png`, orbit: 2, angle: 60, radius: 251, size: 58, shape: "round", glow: "yellow", delay: 0.9 },
  { src: `${ASSET}/dc01064c7093dcc32674876ee3cf5e41c4a485c6.png`, orbit: 2, angle: 180, radius: 251, size: 78, shape: "round", glow: "pink", delay: 1.2 },
  { src: `${ASSET}/d5470a58b02388336141575048720f19a50de832.png`, orbit: 2, angle: 300, radius: 251, size: 58, shape: "square", glow: "blue", delay: 1.5 },
  { src: `${ASSET}/018736aa5d0275c4ce56cfebaf2ae3007d81ca1e.png`, orbit: 3, angle: 130, radius: 325, size: 88, shape: "round", glow: "pink", delay: 1.8 },
  { src: `${ASSET}/c76d8a0b99676de31c014344bfaf75bad090758d.png`, orbit: 4, angle: 30, radius: 399, size: 58, shape: "round", glow: "purple", delay: 2.0 },
  { src: `${ASSET}/7b1b5f039de7b54cc9913e96c1923c3b15a157fa.png`, orbit: 4, angle: 95, radius: 399, size: 88, shape: "square", glow: "orange", delay: 2.1 },
  { src: `${ASSET}/9ae171d8895199349755c43fbff00e122221a027.png`, orbit: 4, angle: 220, radius: 399, size: 88, shape: "square", glow: "pink", delay: 2.2 },
  { src: `${ASSET}/926c9eb7b4bc1df846fa0e39f0b0dc3fefd80671.png`, orbit: 4, angle: 320, radius: 399, size: 58, shape: "round", glow: "purple", delay: 2.3 },
];

export const PARTNER_LOGOS: string[] = [
  `${ASSET}/1e7b0e6fcc016cd28aec5c68990118b8c54c35a5.svg`,
  `${ASSET}/3eac03c183db2ae080d910159211c14843398b61.svg`,
  `${ASSET}/17705a4c0023a0e5a99154dfb10582adbbf4260b.svg`,
  `${ASSET}/0e5f442b09dc5c248e3e60d40a65505fb1887228.svg`,
  `${ASSET}/63f99030ceb459e3c9ab9e429cfa2353491d3816.svg`,
];

/** Four identical copies, so translating by one copy's width loops seamlessly. */
export const TICKER_COPIES = 4;
