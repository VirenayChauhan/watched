/**
 * The hero object: a webcam, modelled as a surface of revolution.
 *
 * A camera is a lathe shape — trace a profile from the back of the body, round
 * the edge, across the front, into the barrel and up over the glass — and
 * revolve it. Cross-sections are squircle rather than circle while they are
 * body, so the thing reads as a device and not a jar, and the glass is a dome
 * because a flat disc lit from one side reads as a hole.
 *
 * Everything here is geometry only: no canvas, no DOM, so it can be tested in
 * Node and rendered headlessly.
 */

export type Vec3 = [number, number, number];

export const normalize = ([x, y, z]: Vec3): Vec3 => {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
};

export type Mesh = {
  verts: Vec3[];
  /** Counter-clockwise seen from outside, so a normal points out of the body. */
  faces: Array<[number, number, number]>;
  /** Ring edges and meridian edges, deduped: what the wireframe draws. */
  edges: Array<[number, number]>;
};

type Station = {
  /** Position along the axis. Negative is the front, towards the viewer. */
  z: number;
  /** Radius before the squircle and squash are applied. */
  r: number;
  /** 0 = circular cross-section, 1 = square with rounded corners. */
  square?: number;
  /** Vertical scale, so the body is wider than it is tall like a real webcam. */
  squash?: number;
};

/**
 * The profile, back to front. Read it as a silhouette of the camera cut in
 * half: back plate, body, front plate, the raised bezel, the barrel, the
 * aperture, the glass.
 */
const PROFILE: Station[] = [
  // Back plate, then the body. Shallow front to back, wider than tall: a webcam
  // is a slab, and a slab that is as deep as it is wide reads as a jar.
  { z: 0.02, r: 0.001 },
  { z: 0.02, r: 0.44, square: 1, squash: 0.72 },
  { z: 0.015, r: 0.6, square: 1, squash: 0.72 },
  { z: 0.005, r: 0.655, square: 1, squash: 0.72 },
  { z: -0.05, r: 0.678, square: 1, squash: 0.72 },
  { z: -0.2, r: 0.68, square: 1, squash: 0.72 },
  { z: -0.34, r: 0.676, square: 1, squash: 0.72 },
  { z: -0.39, r: 0.665, square: 0.98, squash: 0.73 },
  { z: -0.415, r: 0.635, square: 0.92, squash: 0.75 },
  { z: -0.428, r: 0.58, square: 0.7, squash: 0.82 },
  { z: -0.437, r: 0.5, square: 0.45, squash: 0.9 },
  // The front plate, with the bezel standing proud of it.
  { z: -0.462, r: 0.44, square: 0.2, squash: 0.96 },
  { z: -0.475, r: 0.41, square: 0.12, squash: 1 },
  // Barrel, aperture, then the glass dome.
  { z: -0.49, r: 0.39, square: 0.05 },
  { z: -0.5, r: 0.35, square: 0 },
  { z: -0.512, r: 0.32, square: 0 },
  { z: -0.52, r: 0.29, square: 0 },
  { z: -0.54, r: 0.275, square: 0 },
  { z: -0.545, r: 0.225, square: 0 },
  { z: -0.575, r: 0.19, square: 0 },
  { z: -0.605, r: 0.14, square: 0 },
  { z: -0.635, r: 0.075, square: 0 },
  { z: -0.66, r: 0.001 },
];

/** Where the lens sits, for the drawn detail: the aperture ring and the glass. */
export const LENS = {
  /** The bezel's forward-facing ring: where the front plate ends. */
  bezel: { z: -0.475, radius: 0.42 },
  /** Aperture ring: the bright circle. */
  aperture: { radius: 0.29, z: -0.53 },
  /** Glass seat, the rim of the dome. */
  glass: { radius: 0.225, z: -0.545 },
  /** The front plate, where the lamp sits. */
  plate: { z: -0.437 },
  /** Lamp position, on the bezel ring beside the glass. */
  led: [0.27, -0.235, -0.482] as Vec3,
} as const;

/**
 * A squircle ring point. `square` blends a circle into a square with rounded
 * corners; every point is then scaled so the ring still reaches exactly `r`, so
 * turning the squareness up makes the sides flatter without changing the size.
 */
function ringPoint(angle: number, r: number, square: number, squash: number): Vec3 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const e = 1 - 0.45 * square;
  const px = Math.sign(cos) * Math.abs(cos) ** e;
  const py = Math.sign(sin) * Math.abs(sin) ** e;
  const corner = 2 ** ((1 - e) / 2);
  return [(px / corner) * r, ((py / corner) * r) * squash, 0];
}

/** Revolve the profile into a closed mesh. */
export function lathe(profile: Station[] = PROFILE, segments = 64): Mesh {
  const verts: Vec3[] = [];
  const faces: Array<[number, number, number]> = [];
  const edges: Array<[number, number]> = [];
  const seen = new Set<number>();

  /** For each station, the indices of its ring (one index for a pole). */
  const rings: number[][] = [];

  for (const station of profile) {
    const square = station.square ?? 0;
    const squash = station.squash ?? 1;
    const pole = station.r < 0.002;
    const ring: number[] = [];
    if (pole) {
      ring.push(verts.length);
      verts.push([0, 0, station.z]);
    } else {
      for (let j = 0; j < segments; j += 1) {
        const angle = (j / segments) * Math.PI * 2;
        const [x, y] = ringPoint(angle, station.r, square, squash);
        ring.push(verts.length);
        verts.push([x, y, station.z]);
      }
    }
    rings.push(ring);
  }

  const edge = (a: number, b: number) => {
    const key = a < b ? a * 1e6 + b : b * 1e6 + a;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push([a, b]);
  };

  for (let i = 0; i < rings.length - 1; i += 1) {
    const lower = rings[i];
    const upper = rings[i + 1];

    for (let j = 0; j < segments; j += 1) {
      const j2 = (j + 1) % segments;

      if (lower.length === 1) {
        // Fan from a pole at the back.
        faces.push([lower[0], upper[j2], upper[j]]);
        edge(lower[0], upper[j]);
      } else if (upper.length === 1) {
        // Fan into a pole at the front. Wound the same way round as the quads,
        // or the apex of the glass faces backwards and leaves a hole.
        faces.push([lower[j], lower[j2], upper[0]]);
        edge(lower[j], upper[0]);
      } else {
        const a = lower[j];
        const b = lower[j2];
        const c = upper[j2];
        const d = upper[j];
        faces.push([a, b, c], [a, c, d]);
        edge(a, b);
        edge(a, d);
      }
    }

    // The ring itself, once.
    if (upper.length > 1) {
      for (let j = 0; j < segments; j += 1) edge(upper[j], upper[(j + 1) % segments]);
    }
  }

  return { verts, faces, edges };
}

/** Six times the signed volume; if it is negative the winding is inside out. */
function signedVolume({ verts, faces }: Mesh): number {
  let total = 0;
  for (const [a, b, c] of faces) {
    const [ax, ay, az] = verts[a];
    const [bx, by, bz] = verts[b];
    const [cx, cy, cz] = verts[c];
    total +=
      ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return total;
}

/** A closed camera mesh, wound so that every face points out of the body. */
export function cameraMesh(segments = 64): Mesh {
  const mesh = lathe(PROFILE, segments);
  if (signedVolume(mesh) < 0) {
    mesh.faces = mesh.faces.map(([a, b, c]) => [a, c, b] as [number, number, number]);
  }
  return mesh;
}

/**
 * Sparks hanging in the air around the camera. Deterministic: the same seed
 * gives the same picture on every load.
 */
export function buildDust(count: number, seed = 24): Vec3[] {
  const dust: Vec3[] = [];
  let state = seed * 9301 + 49297;
  const next = () => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
  for (let i = 0; i < count; i += 1) {
    const theta = next() * Math.PI * 2;
    const cosPhi = next() * 2 - 1;
    const radius = 1.05 + next() * 0.35;
    const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
    dust.push([
      Math.cos(theta) * sinPhi * radius * 1.15,
      cosPhi * radius * 0.95,
      Math.sin(theta) * sinPhi * radius,
    ]);
  }
  return dust;
}


/**
 * The real silhouette: the edges where a front-facing triangle meets a
 * back-facing one. Returning vertex indices in loop order means the outline is
 * exact — it hugs the rim instead of being estimated from a polar sweep, which
 * is what left dents at the corners and a second outline a few pixels inside
 * the first.
 */
export function meshOutline(faces: Array<[number, number, number]>, facing: Uint8Array): number[][] {
  const owners = new Map<number, number[]>();
  const key = (a: number, b: number) => (a < b ? a * 1e6 + b : b * 1e6 + a);

  for (let f = 0; f < faces.length; f += 1) {
    const [a, b, c] = faces[f];
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = key(p, q);
      const list = owners.get(k);
      if (list) list.push(f);
      else owners.set(k, [f]);
    }
  }

  const links = new Map<number, number[]>();
  const link = (a: number, b: number) => {
    const around = links.get(a);
    if (around) around.push(b);
    else links.set(a, [b]);
  };

  for (const list of owners.values()) {
    if (list.length !== 2) continue;
    const [first, second] = list;
    if (facing[first] === facing[second]) continue;
    // The one edge the two triangles share, linked both ways: the rim is walked
    // from either end.
    const [a, b, c] = faces[first];
    const other = faces[second];
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      if (!other.includes(p) || !other.includes(q)) continue;
      link(p, q);
      link(q, p);
      break;
    }
  }

  // Walk each rim: at every vertex the outline continues along the one edge that
  // is not the one we arrived on, until it comes back to where it started.
  const loops: number[][] = [];
  const open: number[][] = [];
  const visited = new Set<number>();
  for (const start of links.keys()) {
    if (visited.has(start)) continue;
    const loop: number[] = [start];
    const inLoop = new Set([start]);
    let previous = -1;
    let current = start;
    let closed = false;

    for (let step = 0; step < links.size + 2; step += 1) {
      const options = links.get(current) ?? [];
      const next = options.find((v) => v !== previous) ?? options[0];
      if (next === undefined) break;
      if (next === start) {
        closed = true;
        break;
      }
      if (inLoop.has(next)) break;
      loop.push(next);
      inLoop.add(next);
      previous = current;
      current = next;
    }

    for (const vertex of inLoop) visited.add(vertex);
    if (closed) loops.push(loop);
    else if (loop.length > 2) open.push(loop);
  }

  // At a grazing angle the rim can pass through a vertex where three faces meet
  // and the walk has no way on; the long chain is still the outline.
  if (loops.length === 0) {
    open.sort((a, b) => b.length - a.length);
    if (open.length > 0) loops.push(open[0]);
  }

  loops.sort((a, b) => b.length - a.length);
  return loops;
}
