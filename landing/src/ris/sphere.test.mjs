/**
 * The hero canvas is the one part of this page you cannot check by reading it —
 * a malformed icosphere still draws, it just looks like soup. So the geometry
 * is a pure module and these are its invariants: unit vertices, deduped edges,
 * subdiv-2 edge length, and dust that hugs the shell.
 *
 * Run with: npm run test:orb
 */
import { buildDust, icosphere } from "./sphere.ts";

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

console.log(
  failures.length === 0
    ? `\n\x1b[32m${passed}/${passed} sphere checks passed\x1b[0m\n`
    : `\n\x1b[31m${failures.length} failed\x1b[0m: ${failures.join(", ")}\n`,
);

process.exit(failures.length === 0 ? 0 : 1);
