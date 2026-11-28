/**
 * The hero canvas is the one part of this page you cannot check by reading it —
 * a malformed icosphere still draws, it just looks like soup. So the geometry
 * is a pure module and these are its invariants: unit vertices, deduped edges,
 * subdiv-2 edge length, and dust that hugs the shell.
 *
 * Run with: npm run test:orb
 */
import {
  EYE_CENTERS,
  FACE,
  FACE_CURVES,
  buildDust,
  headPoint,
  headSpaceDirection,
  icosphere,
  normalize,
  silhouette,
} from "./sphere.ts";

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
  const tip = headPoint(headSpaceDirection(0, FACE.nose.tipY))[2];
  const above = headPoint(headSpaceDirection(0, FACE.nose.bridgeTop))[2];
  const below = headPoint(headSpaceDirection(0, FACE.nose.wingY - 0.12))[2];
  if (!(tip < above - 0.03)) throw new Error(`nose ${tip.toFixed(2)} does not stand out from the bridge root`);
  if (!(tip < below - 0.03)) throw new Error(`nose ${tip.toFixed(2)} does not stand out from the upper lip`);

  // And nothing else drawn on the face is in front of it.
  for (const curve of FACE_CURVES) {
    if (curve.name === "nose") continue; // its own tip is the point in question
    for (const point of curve.points) {
      if (point[2] < tip - 1e-9) throw new Error(`${curve.name} is in front of the nose`);
    }
  }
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
  // The cranium may bulge, but it must not have features on it: walk the back
  // of the head and look for a ridge where a nose or a brow leaked round.
  const samples = [];
  for (let y = 0.8; y > -0.4; y -= 0.02) {
    const [fx, fy, fz] = headSpaceDirection(0, y);
    samples.push(headPoint([fx, fy, -fz])[2]); // the same height, on the back
  }
  // A ridge is a local maximum; a smooth cranium has none.
  let ridges = 0;
  for (let i = 1; i < samples.length - 1; i += 1) {
    if (samples[i] > samples[i - 1] + 0.006 && samples[i] > samples[i + 1] + 0.006) ridges += 1;
  }
  if (ridges > 0) throw new Error(`the back of the head has ${ridges} ridges on it`);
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
  // Star-shaped about the cloud's centroid, which is the point the bucketing
  // works from — not the centroid of the outline it produces.
  const cx = points.reduce((sum, p) => sum + p[0], 0) / points.length;
  const cy = points.reduce((sum, p) => sum + p[1], 0) / points.length;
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
  // A head is legitimately lopsided here — cranium 0.77 out, chin 0.3 — so the
  // floor is low; what it catches is a spike or a collapse, not the taper.
  const radii = outline.map(([x, y]) => Math.hypot(x - cx, y - cy));
  const smallest = Math.min(...radii);
  const largest = Math.max(...radii);
  if (smallest < largest * 0.3) throw new Error(`outline dents to ${smallest.toFixed(2)} of ${largest.toFixed(2)}`);
});

/* ------------------------------------------------------------------- face */

const curve = (name) => {
  const found = FACE_CURVES.find((entry) => entry.name === name);
  if (!found) throw new Error(`no curve called ${name}`);
  return found.points;
};

const meanY = (points) => points.reduce((sum, p) => sum + p[1], 0) / points.length;

test("landmarks land exactly where the sculpt puts them", () => {
  // If this drifts, a drawn eyebrow stops sitting on the brow ridge.
  let worst = 0;
  for (let px = -0.5; px <= 0.5; px += 0.05) {
    for (let py = -0.8; py <= 0.9; py += 0.05) {
      const [x, y] = headPoint(headSpaceDirection(px, py));
      worst = Math.max(worst, Math.abs(x - px), Math.abs(y - py));
    }
  }
  if (worst > 1e-9) throw new Error(`landmarks are off by ${worst.toExponential(2)}`);
});

test("the face is drawn in the right order, top to bottom", () => {
  const order = ["hairline", "left brow", "left eye", "nose", "upper lip", "lower lip", "chin"];
  const heights = order.map((name) => meanY(curve(name)));
  for (let i = 1; i < heights.length; i += 1) {
    if (heights[i] >= heights[i - 1]) {
      throw new Error(`${order[i]} is not below ${order[i - 1]}`);
    }
  }
});

test("eyes and brows come in mirrored pairs", () => {
  for (const [left, right] of [
    ["left eye", "right eye"],
    ["left brow", "right brow"],
  ]) {
    const a = curve(left);
    const b = curve(right);
    if (a.length !== b.length) throw new Error(`${left} and ${right} differ in length`);
    for (let i = 0; i < a.length; i += 1) {
      const partner = b[i];
      near(a[i][0], -partner[0], 1e-9, `${left} x vs ${right}`);
      near(a[i][1], partner[1], 1e-9, `${left} y vs ${right}`);
    }
  }
});

test("every landmark is on the front of the head and inside it", () => {
  for (const entry of FACE_CURVES) {
    for (const [x, y, z] of entry.points) {
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        throw new Error(`${entry.name} has a non-finite point`);
      }
      if (z >= 0) throw new Error(`${entry.name} wraps round to the back of the head`);
      if (Math.abs(x) > 0.8 || Math.abs(y) > 1.0 || z < -1.35) {
        throw new Error(`${entry.name} is outside the skull`);
      }
    }
  }
});

test("the sockets are dents and the brow ridge is a ridge", () => {
  // Compare the sculpt against the bare ellipsoid at the same direction: a
  // socket is carved in, a brow sticks out. If either flips, a drawn eye ends
  // up on a bump and a drawn brow in a hollow.
  const bare = (px, py) => headSpaceDirection(px, py)[2] * 0.8;
  const eye = headPoint(headSpaceDirection(FACE.eye.x, FACE.eye.y));
  if (!(eye[2] > bare(FACE.eye.x, FACE.eye.y) + 0.05)) {
    throw new Error(`the eye socket is not carved in: ${eye[2].toFixed(3)}`);
  }
  // A ridge is a local maximum in z as you walk up the forehead.
  const along = (dy) => headPoint(headSpaceDirection(FACE.brow.x * 0.7, FACE.brow.y + dy))[2];
  const ridge = along(0);
  if (!(ridge < along(0.07) && ridge < along(-0.07))) {
    throw new Error(`the brow ridge is not standing out: ${ridge.toFixed(3)}`);
  }
});

test("the lips stand in front of the slit cut between them", () => {
  for (const name of ["upper lip", "lower lip"]) {
    for (const [x, y, z] of curve(name)) {
      // The lips converge into the corners, where there is no slit to be in
      // front of; the middle of each lip is what has to stand proud.
      if (Math.abs(x) > FACE.mouth.halfWidth * 0.6) continue;
      const slit = headPoint(headSpaceDirection(x, FACE.mouth.y));
      if (!(z < slit[2])) {
        throw new Error(`${name} at x ${x.toFixed(2)} is behind the slit, not in front of it`);
      }
    }
  }
});

test("the nose bridge is a ridge, not a smudge", () => {
  for (const [x, y, z] of curve("nose")) {
    const left = headPoint(headSpaceDirection(x - 0.07, y));
    const right = headPoint(headSpaceDirection(x + 0.07, y));
    if (!(z < left[2] && z < right[2])) {
      throw new Error(`the bridge at y ${y.toFixed(2)} is not the front-most line`);
    }
  }
});

test("the eyes have pupils, and the pupils are in the eyes", () => {
  if (EYE_CENTERS.length !== 2) throw new Error(`expected two pupils, got ${EYE_CENTERS.length}`);
  for (const pupil of EYE_CENTERS) {
    const eye = pupil[0] < 0 ? curve("left eye") : curve("right eye");
    const xs = eye.map((p) => p[0]);
    const ys = eye.map((p) => p[1]);
    if (
      pupil[0] < Math.min(...xs) ||
      pupil[0] > Math.max(...xs) ||
      pupil[1] < Math.min(...ys) ||
      pupil[1] > Math.max(...ys)
    ) {
      throw new Error("a pupil is outside its eye");
    }
  }
});

console.log(
  failures.length === 0
    ? `\n\x1b[32m${passed}/${passed} sphere checks passed\x1b[0m\n`
    : `\n\x1b[31m${failures.length} failed\x1b[0m: ${failures.join(", ")}\n`,
);

process.exit(failures.length === 0 ? 0 : 1);
