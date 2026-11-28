/**
 * Sphere geometry for the hero canvas. Kept free of any drawing or DOM code so
 * it can be tested in Node (see sphere.test.mjs) — a broken icosphere would
 * otherwise only show up as a weird-looking glow.
 */

export type Vec3 = [number, number, number];

const normalize = ([x, y, z]: Vec3): Vec3 => {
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
