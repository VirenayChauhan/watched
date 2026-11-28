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

  // Brow ridge, then two sockets below it.
  const brow = Math.exp(-(((py - 0.26) / 0.09) ** 2)) * Math.exp(-((px / 0.42) ** 2));
  pz -= 0.05 * brow * front;

  for (const socketX of [-0.26, 0.26]) {
    const dx = (px - socketX) / 0.12;
    const dy = (py - 0.15) / 0.09;
    pz += 0.09 * Math.exp(-(dx * dx + dy * dy)) * front;
  }

  // Nose: a ridge down the midline that ends in a tip.
  const nose = Math.exp(-(((px / 0.1) ** 2) + ((py / 0.17) ** 2)) * 1.5);
  pz -= 0.3 * nose * front;

  // Lips and chin.
  const lips = Math.exp(-(((px / 0.15) ** 2) + (((py + 0.3) / 0.075) ** 2)));
  pz -= 0.07 * lips * front;

  const chin = Math.exp(-(((px / 0.22) ** 2) + (((py + 0.64) / 0.1) ** 2)));
  pz -= 0.06 * chin * front;

  return [px, py, pz];
}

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
