/**
 * Sphere geometry for the hero canvas. Kept free of any drawing or DOM code so
 * it can be tested in Node (see sphere.test.mjs) — a broken icosphere would
 * otherwise only show up as a weird-looking glow.
 */

export type Vec3 = [number, number, number];

export const normalize = ([x, y, z]: Vec3): Vec3 => {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
};

/**
 * An icosphere, subdivided `order` times. Vertices are unit vectors, faces are
 * index triples; the edge list is deduped so each line is drawn once.
 */
export function icosphere(order: number) {
  const t = (1 + Math.sqrt(5)) / 2;
  const seed: Vec3[] = (
    [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ] as Vec3[]
  ).map(normalize);

  let verts: Vec3[] = seed;
  let faces: Array<[number, number, number]> = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  for (let level = 0; level < order; level += 1) {
    const midpoints = new Map<string, number>();
    const midpoint = (a: number, b: number) => {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      const hit = midpoints.get(key);
      if (hit !== undefined) return hit;
      const va = verts[a];
      const vb = verts[b];
      verts = verts.concat([normalize([va[0] + vb[0], va[1] + vb[1], va[2] + vb[2]])]);
      const index = verts.length - 1;
      midpoints.set(key, index);
      return index;
    };

    const next: Array<[number, number, number]> = [];
    for (const [a, b, c] of faces) {
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }

  const seen = new Set<string>();
  const edges: Array<[number, number]> = [];
  for (const [a, b, c] of faces) {
    for (const [i, j] of [[a, b], [b, c], [c, a]] as const) {
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([i, j]);
    }
  }

  return { verts, edges, faces };
}

/** Sparks floating just off the shell, so the sphere reads as a cloud, not a cage. */
export function buildDust(count: number): Vec3[] {
  const points: Vec3[] = [];
  let seed = 987654321;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < count; i += 1) {
    const z = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const r = 0.94 + rand() * 0.22;
    const s = Math.sqrt(1 - z * z);
    points.push([Math.cos(a) * s * r, z * r, Math.sin(a) * s * r]);
  }
  return points;
}

/**
 * Every facial landmark, in head-space (x, y) units. The sculpt in headPoint()
 * and the curves in faceFeatures() read the same numbers, so a drawn eyebrow
 * cannot end up somewhere the mesh has no brow.
 */
/**
 * Measured off a three-quarter bust, then converted into head space by taking
 * the cheekbone width as 1.44 units: the eyes sit on the midline of the skull,
 * the nose runs from just under the brows to two thirds of the way down the
 * face, the mouth is a third of the way from the nose to the chin.
 */
export const FACE = {
  eye: {
    x: 0.3,
    y: 0.15,
    halfWidth: 0.135,
    upperLid: 0.075,
    lowerLid: 0.055,
  },
  brow: {
    x: 0.3,
    y: 0.245,
    halfWidth: 0.21,
    rise: 0.045,
  },
  nose: {
    tipY: -0.2,
    bridgeTop: 0.22,
    wingX: 0.125,
    wingY: -0.245,
  },
  mouth: {
    y: -0.5,
    halfWidth: 0.15,
    padOffset: 0.038,
  },
  chin: { y: -0.6, halfWidth: 0.11 },
  hairline: { y: 0.48, halfWidth: 0.44, arch: 0.07 },
} as const;

/**
 * The head ends at the chin instead of carrying on to the sphere's south pole,
 * which would otherwise drag the jaw into a point. Everything below the mouth
 * is compressed into that shorter span.
 */
const CHIN = 0.78;

function shapeY(y: number): number {
  return y > 0 ? y - 0.05 * y * y : y * CHIN;
}

/**
 * The sculpt, as a table of anatomy rather than a pile of exponentials: each
 * entry is a landmark with a centre, a spread and a signed depth (negative
 * pushes the surface forward, positive carves it in). Mirrored pairs are marked
 * so the two halves stay exactly symmetric; `back` landmarks live on the
 * cranium.
 *
 * Any position a drawn line also has comes from FACE, so the brow is drawn on
 * the brow ridge rather than near it; only the shapes live here.
 */
type Landmark = {
  x: number;
  y: number;
  sx: number;
  sy: number;
  depth: number;
  /** Mirrored across the midline. */
  pair?: boolean;
  /** On the back of the head, where "forward" is the other way round. */
  back?: boolean;
};

const noseMid = (FACE.nose.bridgeTop + FACE.nose.tipY) / 2;

const ANATOMY: Landmark[] = [
  // Brow: two superciliary arches with a softer glabella between them.
  { x: FACE.eye.x * 0.72, y: FACE.brow.y + 0.02, sx: 0.17, sy: 0.055, depth: -0.055, pair: true },
  { x: 0, y: FACE.brow.y + 0.01, sx: 0.1, sy: 0.05, depth: -0.03 },
  // Nasion: the dip at the root of the nose, between the brows.
  { x: 0, y: FACE.nose.bridgeTop - 0.035, sx: 0.06, sy: 0.035, depth: 0.05 },
  // Orbital cavity, an eyeball sitting in it, and the upper lid fold.
  { x: FACE.eye.x, y: FACE.eye.y, sx: 0.12, sy: 0.088, depth: 0.1, pair: true },
  { x: FACE.eye.x, y: FACE.eye.y - 0.008, sx: 0.072, sy: 0.055, depth: -0.04, pair: true },
  { x: FACE.eye.x, y: FACE.eye.y + 0.062, sx: 0.125, sy: 0.026, depth: -0.022, pair: true },
  // Nose: dorsum, tip, alae, and the crease behind each ala.
  { x: 0, y: noseMid, sx: 0.068, sy: 0.175, depth: -0.34 },
  { x: 0, y: FACE.nose.tipY + 0.03, sx: 0.085, sy: 0.055, depth: -0.14 },
  { x: FACE.nose.wingX, y: FACE.nose.wingY + 0.005, sx: 0.055, sy: 0.045, depth: -0.09, pair: true },
  { x: FACE.nose.wingX + 0.06, y: FACE.nose.wingY + 0.015, sx: 0.024, sy: 0.038, depth: 0.03, pair: true },
  // Zygomatic arch: the cheekbone, and the hollow behind it.
  { x: 0.4, y: -0.02, sx: 0.17, sy: 0.11, depth: -0.05, pair: true },
  { x: 0.44, y: -0.16, sx: 0.16, sy: 0.12, depth: 0.035, pair: true },
  // Philtrum, then the lips, with the mouth line cut between them.
  { x: 0, y: FACE.mouth.y + 0.1, sx: 0.022, sy: 0.038, depth: 0.02 },
  { x: 0, y: FACE.mouth.y + FACE.mouth.padOffset, sx: 0.128, sy: 0.03, depth: -0.08 },
  { x: 0, y: FACE.mouth.y - FACE.mouth.padOffset - 0.01, sx: 0.115, sy: 0.036, depth: -0.1 },
  { x: 0, y: FACE.mouth.y, sx: 0.15, sy: 0.012, depth: 0.03 },
  // Mentolabial sulcus, then the chin itself.
  { x: 0, y: FACE.chin.y, sx: 0.105, sy: 0.03, depth: 0.032 },
  { x: 0, y: FACE.chin.y - 0.08, sx: 0.15, sy: 0.055, depth: -0.07 },
  // Temple hollows, behind the brow, above the ear.
  { x: 0.56, y: 0.3, sx: 0.15, sy: 0.19, depth: 0.04, pair: true },
  // Cranium: the occiput bulges, and the forehead is flatter than a sphere.
  { x: 0, y: 0.1, sx: 0.44, sy: 0.4, depth: 0.055, back: true },
  { x: 0, y: 0.42, sx: 0.3, sy: 0.22, depth: 0.03 },
];

const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

const gauss = (dx: number, dy: number, sx: number, sy: number) =>
  Math.exp(-((dx / sx) ** 2) - ((dy / sy) ** 2));

export function headPoint([x, y, z]: Vec3): Vec3 {
  const WIDTH = 0.72;
  const DEPTH = 0.8;

  const py = shapeY(y);

  // An oval skull — widest at the cheekbones — with the jaw pulled in hard
  // toward a narrow chin, and the crown domed. Measured off the bust: the jaw
  // is two thirds the width of the cheekbones and the chin a third.
  const below = Math.max(0, -py);
  const above = Math.max(0, py);
  const taper = (1 - 0.62 * below ** 1.6) * (1 - 0.12 * above ** 3);

  // Hair: everything above the hairline sits a little proud of the skull, with
  // a firm edge where it starts. Without it the cranium is a blank dome and
  // the head reads as an egg from every angle but straight on.
  const hair = 1 + 0.1 * smoothstep(0.28, 0.62, py);

  const px = x * WIDTH * taper * hair;
  const base = z * DEPTH * taper * hair;

  // The face points at −z and the cranium at +z; a landmark on one is never
  // allowed to dent the other.
  const front = base < 0 ? 1 : 0;
  const back = base > 0 ? 1 : 0;

  let pz = base;
  for (const landmark of ANATOMY) {
    const mask = landmark.back ? back : front;
    if (!mask) continue;
    const weight = landmark.pair
      ? Math.max(
          gauss(px - landmark.x, py - landmark.y, landmark.sx, landmark.sy),
          gauss(px + landmark.x, py - landmark.y, landmark.sx, landmark.sy),
        )
      : gauss(px - landmark.x, py - landmark.y, landmark.sx, landmark.sy);
    if (weight > 0.002) pz += landmark.depth * weight * mask;
  }

  return [px, py, pz];
}

/**
 * The sphere direction that headPoint() maps to exactly (px, py) in head
 * space. Inverting the sculpt this way is what lets the drawn features sit on
 * the surface: a landmark placed at the eye socket lands on the eye socket.
 */
export function headSpaceDirection(px: number, py: number): Vec3 {
  // shapeY() flattens the crown and shortens the jaw; run it backwards.
  const y = py > 0 ? (1 - Math.sqrt(Math.max(0, 1 - 0.2 * py))) / 0.1 : py / CHIN;
  const below = Math.max(0, -py);
  const above = Math.max(0, py);
  const taper = (1 - 0.62 * below ** 1.6) * (1 - 0.12 * above ** 3);
  const hair = 1 + 0.1 * smoothstep(0.28, 0.62, py);
  const x = px / (0.72 * taper * hair);
  const z = -Math.sqrt(Math.max(0, 1 - x * x - y * y));
  return [x, y, z];
}

/** A landmark in head space → the point on the sculpted surface. */
const onFace = (px: number, py: number): Vec3 => headPoint(headSpaceDirection(px, py));

export type FaceCurve = {
  name: string;
  kind: "eye" | "brow" | "line";
  closed: boolean;
  points: Vec3[];
};

const SAMPLES = 13;

/** Eyelids: the upper arc out, the lower arc back, closed at both corners. */
function eyeCurve(side: -1 | 1): Vec3[] {
  const { x, y, halfWidth, upperLid, lowerLid } = FACE.eye;
  const points: Vec3[] = [];
  const at = (t: number) => side * (x - halfWidth + 2 * halfWidth * t);
  // Outer corners ride up and inner ones drop, on both sides of the face.
  const tilt = (px: number) => (0.015 * (Math.abs(px) - x)) / halfWidth;

  for (let i = 0; i < SAMPLES; i += 1) {
    const t = i / (SAMPLES - 1);
    const px = at(t);
    // A flatter, heavier upper lid: sin^0.65 fills out the middle and takes the
    // needle points off the corners.
    points.push(onFace(px, y + upperLid * Math.sin(Math.PI * t) ** 0.65 + tilt(px)));
  }
  for (let i = SAMPLES - 2; i >= 1; i -= 1) {
    const t = i / (SAMPLES - 1);
    const px = at(t);
    points.push(onFace(px, y - lowerLid * Math.sin(Math.PI * t) ** 0.8 + tilt(px)));
  }
  return points;
}

/** The crease above the upper lid, which is most of what makes an eye an eye. */
function creaseCurve(side: -1 | 1): Vec3[] {
  const { x, y, halfWidth, upperLid } = FACE.eye;
  const points: Vec3[] = [];
  for (let i = 0; i < 7; i += 1) {
    const t = i / 6;
    const px = side * (x - halfWidth + 2 * halfWidth * t);
    // Runs above the lid, dipping toward the corners.
    const lift = upperLid + 0.035 + 0.018 * Math.sin(Math.PI * t) - 0.02 * t;
    points.push(onFace(px, y + lift));
  }
  return points;
}

/** An eyebrow: lowest at the inner end, rising over the outer third. */
function browCurve(side: -1 | 1): Vec3[] {
  const { x, y, halfWidth, rise } = FACE.brow;
  const points: Vec3[] = [];
  for (let i = 0; i < 9; i += 1) {
    const t = i / 8;
    const px = side * (x - halfWidth + 2 * halfWidth * t);
    points.push(onFace(px, y + rise * t + 0.03 * Math.sin(Math.PI * t)));
  }
  return points;
}

/** The bridge of the nose, from between the brows down to the tip. */
function noseCurve(): Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i < 9; i += 1) {
    const t = i / 8;
    points.push(onFace(0, FACE.nose.bridgeTop - (FACE.nose.bridgeTop - FACE.nose.tipY) * t));
  }
  return points;
}

/** The base of the nose: under the tip, out to both wings. */
function noseBaseCurve(): Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i < 11; i += 1) {
    const t = i / 10;
    const px = (-1 + 2 * t) * FACE.nose.wingX;
    // Rises a little at the columella under the tip, dips into each wing.
    points.push(onFace(px, FACE.nose.wingY + 0.018 * Math.sin(Math.PI * t) ** 1.4));
  }
  return points;
}

/** The upper lip and the lower lip, meeting at the corners of the mouth. */
function lipCurve(upper: boolean): Vec3[] {
  const points: Vec3[] = [];
  const span = upper ? 1 : 0.86;
  for (let i = 0; i < 11; i += 1) {
    const t = i / 10;
    const px = (-1 + 2 * t) * FACE.mouth.halfWidth * span;
    // Ride the crest of the lip pad, so the line sits on the lip rather than
    // sliding off it into the slit or onto the chin.
    const bow = Math.sin(Math.PI * t) ** 1.1;
    const offset = upper ? FACE.mouth.padOffset : -FACE.mouth.padOffset;
    points.push(onFace(px, FACE.mouth.y + offset * bow));
  }
  return points;
}

/** The line under the lower lip, where the chin begins. */
function chinCurve(): Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i < 7; i += 1) {
    const t = i / 6;
    const px = (-1 + 2 * t) * FACE.chin.halfWidth;
    points.push(onFace(px, FACE.chin.y - 0.05 * Math.sin(Math.PI * t)));
  }
  return points;
}

/** The top of the forehead, where hair would start. */
function hairlineCurve(): Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i < 13; i += 1) {
    const t = i / 12;
    const px = (-1 + 2 * t) * FACE.hairline.halfWidth;
    points.push(onFace(px, FACE.hairline.y + FACE.hairline.arch * Math.sin(Math.PI * t)));
  }
  return points;
}

/**
 * Everything drawn on the face, in head space. The canvas only has to project
 * these: because they are built from the same surface as the mesh, they cannot
 * float in front of it or sink into it.
 */
export function faceFeatures(): FaceCurve[] {
  return [
    { name: "left eye", kind: "eye", closed: true, points: eyeCurve(-1) },
    { name: "right eye", kind: "eye", closed: true, points: eyeCurve(1) },
    { name: "left brow", kind: "brow", closed: false, points: browCurve(-1) },
    { name: "right brow", kind: "brow", closed: false, points: browCurve(1) },
    { name: "left crease", kind: "line", closed: false, points: creaseCurve(-1) },
    { name: "right crease", kind: "line", closed: false, points: creaseCurve(1) },
    { name: "nose", kind: "line", closed: false, points: noseCurve() },
    { name: "nose base", kind: "line", closed: false, points: noseBaseCurve() },
    { name: "upper lip", kind: "line", closed: false, points: lipCurve(true) },
    { name: "lower lip", kind: "line", closed: false, points: lipCurve(false) },
    { name: "chin", kind: "line", closed: false, points: chinCurve() },
    { name: "hairline", kind: "line", closed: false, points: hairlineCurve() },
  ];
}

export const FACE_CURVES: FaceCurve[] = faceFeatures();

/** Pupils, so a detector keypoint and the drawn eye agree. */
export const EYE_CENTERS: Vec3[] = [-1, 1].map((side) => onFace(side * FACE.eye.x, FACE.eye.y));
/**
 * The closed outline of a projected point cloud, as a star-shaped polygon
 * around its centroid: bucket the points by angle, keep the furthest in each
 * bucket, and return them in angular order.
 *
 * This is how the glowing contour is drawn, and it is deliberately not a
 * hand-drawn profile — a silhouette computed from the same points that make the
 * head cannot drift away from it, whatever the head is doing.
 */
export function silhouette(
  points: Array<[number, number]>,
  buckets = 56,
  scale = 1,
): Array<[number, number]> {
  if (points.length === 0) return [];

  let cx = 0;
  let cy = 0;
  for (const [x, y] of points) {
    cx += x;
    cy += y;
  }
  cx /= points.length;
  cy /= points.length;

  const tau = Math.PI * 2;
  const furthest = new Array<{ r: number; x: number; y: number } | null>(buckets).fill(null);

  for (const [x, y] of points) {
    const dx = x - cx;
    const dy = y - cy;
    const angle = (Math.atan2(dy, dx) + tau) % tau;
    const index = Math.min(buckets - 1, Math.floor((angle / tau) * buckets));
    const r = Math.hypot(dx, dy);
    const held = furthest[index];
    if (!held || r > held.r) furthest[index] = { r, x, y };
  }

  const outline: Array<[number, number]> = [];
  for (const held of furthest) {
    if (!held) continue;
    outline.push([cx + (held.x - cx) * scale, cy + (held.y - cy) * scale]);
  }
  return outline;
}
