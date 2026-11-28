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
export const FACE = {
  eye: {
    // Head width is 1.44 here, and a face is roughly five eyes wide: two eyes
    // of 0.3 with one eye of gap between them, centred at ±0.3.
    x: 0.3,
    y: 0.15,
    halfWidth: 0.16,
    upperLid: 0.1,
    lowerLid: 0.072,
    socket: 0.1,
    spreadX: 0.12,
    spreadY: 0.09,
  },
  brow: {
    x: 0.26,
    y: 0.27,
    halfWidth: 0.2,
    rise: 0.055,
    width: 0.42,
    spread: 0.09,
    depth: 0.05,
  },
  nose: {
    tipY: -0.1,
    bridgeTop: 0.24,
    width: 0.1,
    length: 0.27,
    depth: 0.34,
    wingX: 0.105,
    wingY: -0.145,
  },
  mouth: {
    y: -0.34,
    halfWidth: 0.23,
    width: 0.17,
    padOffset: 0.042,
    padSpread: 0.05,
    // The lower lip is the fuller one, and it has to be: the lower face falls
    // away under the mouth, so an even pair leaves the bottom lip behind the
    // slit instead of in front of it.
    upperPadDepth: 0.085,
    lowerPadDepth: 0.125,
    slitDepth: 0.035,
    slitSpread: 0.016,
  },
  chin: { y: -0.64, halfWidth: 0.17, width: 0.23 },
  hairline: { y: 0.58, halfWidth: 0.46, arch: 0.09 },
} as const;

/**
 * Turn a point on the unit sphere into a point on a head.
 *
 * The mesh topology stays a sphere — what changes is where each vertex sits.
 * An egg-shaped skull, a jaw that narrows toward the chin, then the features
 * that make it legible as a face: brow, eye sockets, a nose ridge with a tip,
 * lips. The face points toward **-z**, which is the side the camera sees.
 *
 * Only the front hemisphere gets the features (`front`), so the back of the
 * head stays a smooth cranium instead of collecting a second nose.
 */
export function headPoint([x, y, z]: Vec3): Vec3 {
  const WIDTH = 0.72;
  const DEPTH = 0.8;

  let px = x * WIDTH;
  let py = y;
  let pz = z * DEPTH;

  // Jaw: below the cheeks the head narrows toward the chin.
  const below = Math.max(0, -py);
  px *= 1 - 0.5 * below * below;
  pz *= 1 - 0.18 * below * below;

  // Crown: a little flatter than a sphere.
  if (py > 0) py -= 0.05 * py * py;

  const front = pz < 0 ? 1 : 0;

  // Brow ridge, then the two sockets under it.
  const brow =
    Math.exp(-(((py - FACE.brow.y) / FACE.brow.spread) ** 2)) *
    Math.exp(-((px / FACE.brow.width) ** 2));
  pz -= FACE.brow.depth * brow * front;

  for (const side of [-1, 1]) {
    const dx = (px - side * FACE.eye.x) / FACE.eye.spreadX;
    const dy = (py - FACE.eye.y) / FACE.eye.spreadY;
    pz += FACE.eye.socket * Math.exp(-(dx * dx + dy * dy)) * front;
  }

  // Nose: a ridge down the midline rising to a tip, with two soft wings.
  const nose = Math.exp(
    -(((px / FACE.nose.width) ** 2) + (((py - FACE.nose.tipY) / FACE.nose.length) ** 2)) * 1.5,
  );
  pz -= FACE.nose.depth * nose * front;

  for (const side of [-1, 1]) {
    const dx = (px - side * FACE.nose.wingX) / 0.05;
    const dy = (py - FACE.nose.wingY) / 0.035;
    pz += 0.03 * Math.exp(-(dx * dx + dy * dy)) * front;
  }

  // Lips: an upper and a fuller lower pad, with a slit cut between them.
  for (const side of [-1, 1]) {
    const pad = Math.exp(
      -(
        (px / FACE.mouth.width) ** 2 +
        ((py - (FACE.mouth.y + side * FACE.mouth.padOffset)) / FACE.mouth.padSpread) ** 2
      ),
    );
    const depth = side > 0 ? FACE.mouth.upperPadDepth : FACE.mouth.lowerPadDepth;
    pz -= depth * pad * front;
  }

  const slit = Math.exp(
    -(
      (px / (FACE.mouth.width * 1.25)) ** 2 +
      ((py - FACE.mouth.y) / FACE.mouth.slitSpread) ** 2
    ),
  );
  pz += FACE.mouth.slitDepth * slit * front;

  // Chin.
  const chin = Math.exp(-(((px / FACE.chin.width) ** 2) + (((py - FACE.chin.y) / 0.1) ** 2)));
  pz -= 0.06 * chin * front;

  return [px, py, pz];
}

/**
 * The sphere direction that headPoint() maps to exactly (px, py) in head
 * space. Inverting the sculpt this way is what lets the drawn features sit on
 * the surface: a landmark placed at the eye socket lands on the eye socket.
 */
export function headSpaceDirection(px: number, py: number): Vec3 {
  // headPoint flattens the crown with py -= 0.05 * py²; run that backwards.
  const y = py > 0 ? (1 - Math.sqrt(Math.max(0, 1 - 0.2 * py))) / 0.1 : py;
  const below = Math.max(0, -py);
  const jaw = 1 - 0.5 * below * below;
  const x = px / (0.72 * jaw);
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
  const tilt = (px: number) => (0.03 * (Math.abs(px) - x)) / halfWidth;

  for (let i = 0; i < SAMPLES; i += 1) {
    const t = i / (SAMPLES - 1);
    const px = at(t);
    points.push(onFace(px, y + upperLid * Math.sin(Math.PI * t) ** 0.8 + tilt(px)));
  }
  for (let i = SAMPLES - 2; i >= 1; i -= 1) {
    const t = i / (SAMPLES - 1);
    const px = at(t);
    points.push(onFace(px, y - lowerLid * Math.sin(Math.PI * t) + tilt(px)));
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

/** The fold under one nostril. */
function nostrilCurve(side: -1 | 1): Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i < 5; i += 1) {
    const t = i / 4;
    const px = side * (FACE.nose.wingX - 0.04 + 0.08 * t);
    points.push(onFace(px, FACE.nose.wingY - 0.03 * Math.sin(Math.PI * t) ** 0.7));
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
    { name: "nose", kind: "line", closed: false, points: noseCurve() },
    { name: "left nostril", kind: "line", closed: false, points: nostrilCurve(-1) },
    { name: "right nostril", kind: "line", closed: false, points: nostrilCurve(1) },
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
