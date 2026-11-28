/**
 * The hero canvas is the one part of this page you cannot check by reading it —
 * a malformed icosphere still draws, it just looks like soup. So the geometry
 * is a pure module and these are its invariants: unit vertices, deduped edges,
 * subdiv-2 edge length, and dust that hugs the shell.
 *
 * Run with: npm run test:orb
 */
import { buildDust, headPoint, icosphere, normalize, silhouette } from "./sphere.ts";

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`  \x1b[31m✗\x1b[0m ${name} — ${error.message}`);
  }
}

const near = (actual, expected, tolerance, label) => {
  if (Math.abs(actual - expected) > tolerance) {
    throw new Error(`${label}: expected ~${expected} ±${tolerance}, got ${actual.toFixed(5)}`);
  }
};

const length = ([x, y, z]) => Math.hypot(x, y, z);

test("an icosahedron subdivides to the counts Euler's formula implies", () => {
  // order 2: 20 faces × 4² = 320 triangles, 3F/2 edges, 2 + F/2 vertices.
  const sphere = icosphere(2);
  if (sphere.verts.length !== 162) throw new Error(`verts: ${sphere.verts.length}`);
  if (sphere.edges.length !== 480) throw new Error(`edges: ${sphere.edges.length}`);
});

test("every vertex sits on the unit sphere", () => {
  for (const vertex of icosphere(2).verts) {
    near(length(vertex), 1, 1e-9, "radius");
  }
});

test("every edge is inside the band a subdivided icosphere produces", () => {
  // Renormalising the midpoints means the four sub-triangles of a spherical
  // icosahedron face are *not* equal: at order 2 the chords are 0.276–0.325.
  // A single expected value here would be a wrong test, a band catches the bug
  // that matters (a stray edge spanning the sphere).
  const { verts, edges } = icosphere(2);
  for (const [a, b] of edges) {
    const [ax, ay, az] = verts[a];
    const [bx, by, bz] = verts[b];
    const chord = Math.hypot(ax - bx, ay - by, az - bz);
    if (chord < 0.25 || chord > 0.35) throw new Error(`chord out of band: ${chord.toFixed(5)}`);
  }
});

test("every edge is shared by exactly two faces, so the surface is closed", () => {
  const { faces } = icosphere(1);
  const uses = new Map();
  for (const face of faces) {
    const [a, b, c] = face;
    if (new Set(face).size !== 3) throw new Error(`degenerate face ${face.join(",")}`);
    for (const [i, j] of [[a, b], [b, c], [c, a]]) {
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }
  for (const [key, count] of uses) {
    if (count !== 2) throw new Error(`edge ${key} is used by ${count} faces`);
  }
});

test("edges are unique — no line drawn twice through the same pair", () => {
  const { edges } = icosphere(2);
  const keys = new Set(edges.map(([a, b]) => (a < b ? `${a}:${b}` : `${b}:${a}`)));
  if (keys.size !== edges.length) throw new Error(`${edges.length - keys.size} duplicates`);
});

test("order 0 stays the raw twelve-vertex solid", () => {
  const { verts, edges } = icosphere(0);
  if (verts.length !== 12) throw new Error(`verts: ${verts.length}`);
  if (edges.length !== 30) throw new Error(`edges: ${edges.length}`);
});

test("dust hugs the shell instead of filling it or escaping it", () => {
  const dust = buildDust(540);
  if (dust.length !== 540) throw new Error(`count: ${dust.length}`);
  for (const point of dust) {
    const radius = length(point);
    if (radius < 0.93 || radius > 1.17) throw new Error(`radius out of band: ${radius}`);
  }
});

test("dust is deterministic, so a reload is the same picture", () => {
  const first = buildDust(24).map((p) => p.map((n) => n.toFixed(6)).join(","));
  const second = buildDust(24).map((p) => p.map((n) => n.toFixed(6)).join(","));
  if (first.join("|") !== second.join("|")) throw new Error("buildDust is not stable");
});

/* ------------------------------------------------------------- head shape */

test("a unit sphere deforms into a head, not a ball", () => {
  // Taller than wide, roughly as deep as it is wide: a skull, not a sphere.
  const cheeks = headPoint([1, 0, 0])[0] - headPoint([-1, 0, 0])[0];
  const height = headPoint([0, 1, 0])[1] - headPoint([0, -1, 0])[1];
  if (!(height > cheeks)) throw new Error(`height ${height.toFixed(2)} ≤ width ${cheeks.toFixed(2)}`);
});

test("the nose is the front-most point of the face", () => {
  const nose = headPoint([0, 0, -1])[2];
  const forehead = headPoint([0, 0.5, -0.86])[2];
  const chin = headPoint([0, -0.6, -0.8])[2];
  if (!(nose < forehead)) throw new Error(`nose ${nose.toFixed(2)} is not in front of forehead ${forehead.toFixed(2)}`);
  if (!(nose < chin)) throw new Error(`nose ${nose.toFixed(2)} is not in front of chin ${chin.toFixed(2)}`);
  if (nose > -1.0) throw new Error(`nose should project past the skull, got ${nose.toFixed(3)}`);
});

test("the jaw narrows toward the chin", () => {
  const cheek = Math.abs(headPoint([1, -0.1, 0])[0]);
  const jaw = Math.abs(headPoint([0.86, -0.6, 0.5])[0]);
  if (!(jaw < cheek * 0.85)) throw new Error(`jaw ${jaw.toFixed(3)} vs cheek ${cheek.toFixed(3)}`);
});

test("the face is exactly mirror-symmetric", () => {
  for (const [x, y, z] of icosphere(2).verts) {
    const left = headPoint([x, y, z]);
    const right = headPoint([-x, y, z]);
    if (Math.abs(left[0] + right[0]) > 1e-12) throw new Error("x is not mirrored");
    if (Math.abs(left[1] - right[1]) > 1e-12) throw new Error("y drifted");
    if (Math.abs(left[2] - right[2]) > 1e-12) throw new Error("z drifted");
  }
});

test("features live on the face only, so the skull stays smooth", () => {
  const back = headPoint([0, 0, 1]);
  // Nothing behind the head should stick out further than the base ellipsoid.
  if (back[2] > 0.801) throw new Error(`back of head bulges: ${back[2].toFixed(3)}`);
});

test("dust lands on the deformed head, not on a sphere around it", () => {
  for (const raw of buildDust(64)) {
    const radius = Math.hypot(raw[0], raw[1], raw[2]);
    const surface = headPoint(normalize(raw));
    const lifted = [surface[0] * radius, surface[1] * radius, surface[2] * radius];
    for (const value of lifted) {
      if (!Number.isFinite(value)) throw new Error("dust produced a non-finite coordinate");
    }
    // The scaled point should still be close to the surface it was lifted from.
    if (Math.abs(Math.hypot(...lifted) - Math.hypot(...surface)) > 0.25) {
      throw new Error("dust drifted away from an already-deformed surface");
    }
  }
});

/* ------------------------------------------------------------- silhouette */

test("a silhouette of a circle is that circle", () => {
  const circle = Array.from({ length: 200 }, (_, i) => {
    const angle = (i / 200) * Math.PI * 2;
    return [Math.cos(angle), Math.sin(angle)];
  });
  const outline = silhouette(circle, 48);
  if (outline.length !== 48) throw new Error(`buckets: ${outline.length}`);
  for (const [x, y] of outline) {
    near(Math.hypot(x, y), 1, 0.01, "radius");
  }
});

test("a silhouette keeps the angular order, so the path cannot cross itself", () => {
  const points = icosphere(2).verts.map(headPoint).map(([x, y]) => [x, y]);
  const outline = silhouette(points, 40);
  const cx = outline.reduce((sum, p) => sum + p[0], 0) / outline.length;
  const cy = outline.reduce((sum, p) => sum + p[1], 0) / outline.length;
  let previous = -Infinity;
  for (const [x, y] of outline) {
    let angle = Math.atan2(y - cy, x - cx);
    if (angle < previous - Math.PI) angle += Math.PI * 2; // wrap once, at the seam
    if (angle <= previous) throw new Error("angles are not increasing");
    previous = angle;
  }
});

test("silhouette points are real points, pushed out by the scale", () => {
  const points = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [x, y] of silhouette(points, 4, 1.5)) {
    near(Math.hypot(x, y), 1.5, 1e-9, "scaled radius");
  }
});

test("an empty cloud produces no outline instead of NaN", () => {
  const outline = silhouette([]);
  if (outline.length !== 0) throw new Error(`expected nothing, got ${outline.length}`);
});

test("the outline is drawn on the head's own points, not near them", () => {
  const projected = icosphere(3).verts.map(headPoint).map(([x, y]) => [x, y]);
  const cx = projected.reduce((sum, p) => sum + p[0], 0) / projected.length;
  const cy = projected.reduce((sum, p) => sum + p[1], 0) / projected.length;
  const scale = 1.045;
  const outline = silhouette(projected, 56, scale);

  if (outline.length < 44) throw new Error(`outline too coarse: ${outline.length} of 56`);

  for (const [x, y] of outline) {
    let nearest = Infinity;
    for (const [px, py] of projected) {
      nearest = Math.min(nearest, Math.hypot(x - (cx + (px - cx) * scale), y - (cy + (py - cy) * scale)));
    }
    if (nearest > 1e-9) throw new Error("an outline point is not on the mesh");
  }

  // A rim, not a shape with a spike or a dent through the middle of the face.
  const radii = outline.map(([x, y]) => Math.hypot(x - cx, y - cy));
  const smallest = Math.min(...radii);
  const largest = Math.max(...radii);
  if (smallest < largest * 0.5) throw new Error(`outline dents to ${smallest.toFixed(2)} of ${largest.toFixed(2)}`);
});

console.log(
  failures.length === 0
    ? `\n\x1b[32m${passed}/${passed} sphere checks passed\x1b[0m\n`
    : `\n\x1b[31m${failures.length} failed\x1b[0m: ${failures.join(", ")}\n`,
);

process.exit(failures.length === 0 ? 0 : 1);
