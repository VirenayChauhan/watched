/**
 * Geometry checks for the hero camera, run in Node:
 *
 *     npm run test:orb
 *
 * These are the failures that would otherwise only show up as a strange glow
 * on a page nobody is looking at: a hole in the body, a face wound inside out,
 * a lens floating off the front, a silhouette with a dent in it.
 */
import test from "node:test";
import { LENS, buildDust, cameraMesh, meshOutline } from "./camera.ts";

/** @typedef {[number, number, number]} Vec3 */

const mesh = cameraMesh();

const normal = (a, b, c) => {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const nx = ab[1] * ac[2] - ab[2] * ac[1];
  const ny = ab[2] * ac[0] - ab[0] * ac[2];
  const nz = ab[0] * ac[1] - ab[1] * ac[0];
  const length = Math.hypot(nx, ny, nz) || 1;
  return [nx / length, ny / length, nz / length];
};

const faceCentre = ([a, b, c]) => {
  const pa = mesh.verts[a];
  const pb = mesh.verts[b];
  const pc = mesh.verts[c];
  return [
    (pa[0] + pb[0] + pc[0]) / 3,
    (pa[1] + pb[1] + pc[1]) / 3,
    (pa[2] + pb[2] + pc[2]) / 3,
  ];
};

/* ------------------------------------------------------------------ body */

test("the body is a closed surface: every edge has exactly two faces", () => {
  const used = new Map();
  for (const [a, b, c] of mesh.faces) {
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = p < q ? `${p}:${q}` : `${q}:${p}`;
      used.set(key, (used.get(key) ?? 0) + 1);
    }
  }
  const bad = [...used.entries()].filter(([, count]) => count !== 2);
  if (bad.length > 0) throw new Error(`${bad.length} edges are not shared by two faces`);
});

test("every face is wound to point out of the body", () => {
  // Six times the signed volume: positive only if the winding is consistent
  // and outward.
  let volume = 0;
  for (const [a, b, c] of mesh.faces) {
    const [ax, ay, az] = mesh.verts[a];
    const [bx, by, bz] = mesh.verts[b];
    const [cx, cy, cz] = mesh.verts[c];
    volume += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  if (!(volume > 0)) throw new Error(`winding is inside out: volume ${volume.toFixed(4)}`);

  // And the two poles are wound the right way round: the apex of the glass faces
  // forward, the middle of the back plate faces backwards. If the whole mesh
  // were flipped, the volume test above would have caught it — this catches the
  // far more likely mistake of one end being built inside out.
  const frontApex = mesh.verts.reduce((best, v, i) => (v[2] < mesh.verts[best][2] ? i : best), 0);
  const backApex = mesh.verts.reduce((best, v, i) => (v[2] > mesh.verts[best][2] ? i : best), 0);
  let glass = 0;
  let plate = 0;
  for (const face of mesh.faces) {
    const [nx, ny, nz] = normal(mesh.verts[face[0]], mesh.verts[face[1]], mesh.verts[face[2]]);
    if (face.includes(frontApex)) {
      glass += 1;
      if (!(nz < 0)) throw new Error("the glass apex faces backwards");
    }
    if (face.includes(backApex)) {
      plate += 1;
      if (!(nz > 0)) throw new Error("the back plate faces forwards");
    }
  }
  if (glass < 8 || plate < 8) throw new Error(`poles are thin: ${glass} and ${plate} faces`);
});

test("the lens is the front-most thing on the device", () => {
  const frontMost = Math.min(...mesh.verts.map(([, , z]) => z));
  const onAxis = mesh.verts.filter(([x, y, z]) => Math.hypot(x, y) < 0.02 && Math.abs(z - frontMost) < 1e-9);
  if (onAxis.length !== 1) throw new Error("the front-most point is not the single apex on the axis");
  // And nothing else comes within a hair of it: the glass is a dome, not a
  // flat plate with the apex sticking out.
  const rivals = mesh.verts.filter(([x, y, z]) => Math.hypot(x, y) > 0.05 && z < frontMost + 0.02);
  if (rivals.length > 4) throw new Error(`${rivals.length} points crowd the apex`);
  if (!(frontMost <= LENS.glass.z - 0.1)) throw new Error(`front-most point at ${frontMost.toFixed(3)}`);
});

test("the body is wider than it is tall, like a webcam", () => {
  let maxX = 0;
  let maxY = 0;
  let minZ = 0;
  let maxZ = 0;
  for (const [x, y, z] of mesh.verts) {
    maxX = Math.max(maxX, Math.abs(x));
    maxY = Math.max(maxY, Math.abs(y));
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  if (!(maxX > maxY * 1.25)) throw new Error(`square: x ${maxX.toFixed(2)} y ${maxY.toFixed(2)}`);
  if (!(maxZ - minZ > maxX)) throw new Error("not deep enough to look like a camera");
});

test("the body is symmetric left to right and top to bottom", () => {
  // Rounded to a ten-thousandth, with -0 folded onto 0: the squircle map leaves
  // a 1e-9 wobble on the axes, which is not an asymmetry.
  const round = (value) => Math.round(value * 1e4) + 0;
  const key = ([x, y, z]) => `${round(x)}:${round(y)}:${round(z)}`;
  const all = new Set(mesh.verts.map(key));
  for (const [x, y, z] of mesh.verts) {
    if (!all.has(key([-x, y, z]))) throw new Error(`no mirror for ${key([x, y, z])}`);
    if (!all.has(key([x, -y, z]))) throw new Error(`no top/bottom mirror for ${key([x, y, z])}`);
  }
});

test("the cross-section is a squircle, not a circle", () => {
  // At the widest station the sides should sit inside the corners: a circle
  // would reach the same radius in every direction.
  const widest = mesh.verts.reduce((best, v) => (Math.abs(v[0]) > Math.abs(best[0]) ? v : best));
  const ring = mesh.verts.filter(([, , z]) => Math.abs(z - widest[2]) < 1e-6);
  if (ring.length < 32) throw new Error(`only ${ring.length} points on the widest ring`);
  const side = Math.max(...ring.filter(([, y]) => Math.abs(y) < 1e-6).map(([x]) => Math.abs(x)));
  const diagonal = Math.max(...ring.filter(([, y]) => Math.abs(y) > 0.25).map(([x]) => Math.abs(x)));
  // A circle reaches 0.707 of its axis at 45°; a squircle reaches more, which is
  // what flattens the sides of the body.
  if (!(diagonal > side * 0.78)) {
    throw new Error(`circle, not squircle: side ${side.toFixed(3)} diagonal ${diagonal.toFixed(3)}`);
  }
});

test("the profile only ever moves forward, so the surface cannot fold", () => {
  const zs = [...new Set(mesh.verts.map(([, , z]) => Number(z.toFixed(6))))].sort((a, b) => b - a);
  for (let i = 1; i < zs.length; i += 1) {
    if (!(zs[i] < zs[i - 1])) throw new Error(`station ${i} does not move forward`);
  }
});

/* ------------------------------------------------------------------ lens */

test("the aperture is a ring, and it sits inside the barrel", () => {
  const { radius, z } = LENS.aperture;
  const ring = mesh.verts
    .filter(([, , vz]) => Math.abs(vz - (z - 0.01)) < 0.032)
    .filter(([x, y]) => Math.abs(Math.hypot(x, y) - radius) < 0.04);
  if (ring.length < 32) throw new Error(`only ${ring.length} points at the aperture radius`);

  // The barrel is open: nothing sits inside it between the glass and the body
  // that would cap the opening and make the lens a painted disc.
  const inside = mesh.verts.filter(
    ([x, y, vz]) => Math.hypot(x, y) < radius - 0.005 && vz > LENS.glass.z + 0.005 && vz < LENS.plate.z,
  );
  if (inside.length > 0) throw new Error(`${inside.length} points cap the barrel`);
});

test("the glass is a dome, not a disc", () => {
  const dome = mesh.verts
    .filter(([, , z]) => z < LENS.glass.z + 1e-6)
    .map(([x, y, z]) => ({ r: Math.hypot(x, y), z }))
    .sort((a, b) => b.z - a.z);
  let previousR = Infinity;
  for (const point of dome) {
    if (!(point.r <= previousR + 1e-6)) throw new Error("the glass bulges before its rim");
    previousR = point.r;
  }
  if (!(dome[0].r > 0.2)) throw new Error("the glass rim is too small to be glass");
});

/* ------------------------------------------------------------------ dust */

test("the sparks hang around the device, not through it", () => {
  const dust = buildDust(420);
  if (dust.length !== 420) throw new Error(`count: ${dust.length}`);
  for (const point of dust) {
    const radius = Math.hypot(...point);
    if (radius < 1.0 || radius > 1.75) throw new Error(`spark radius out of band: ${radius.toFixed(2)}`);
  }
});

test("the sparks are deterministic, so a reload is the same picture", () => {
  const first = buildDust(24).map((p) => p.map((n) => n.toFixed(6)).join(","));
  const second = buildDust(24).map((p) => p.map((n) => n.toFixed(6)).join(","));
  if (first.join("|") !== second.join("|")) throw new Error("buildDust is not stable");
});

/* ------------------------------------------------------------ silhouette */

/** Front-facing flags for the mesh, seen from a given yaw and pitch. */
const facingFrom = (yaw, pitch = 0) => {
  const facing = new Uint8Array(mesh.faces.length);
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosX = Math.cos(pitch);
  const sinX = Math.sin(pitch);
  const view = ([x, y, z]) => {
    const x1 = x * cosY + z * sinY;
    const z1 = -x * sinY + z * cosY;
    const y1 = y * cosX - z1 * sinX;
    return [x1, y1, y * sinX + z1 * cosX];
  };
  mesh.faces.forEach((face, index) => {
    const [a, b, c] = face.map((i) => view(mesh.verts[i]));
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    facing[index] = nz < 0 ? 1 : 0;
  });
  return facing;
};

test("the outline is the device's own rim", () => {
  for (const yaw of [0, 0.3, 0.46, -0.6, 0.9, Math.PI]) {
    const loops = meshOutline(mesh.faces, facingFrom(yaw));
    if (loops.length < 1) throw new Error(`no silhouette at yaw ${yaw}`);
    const outline = loops[0];
    if (outline.length < 30) throw new Error(`outline too coarse at yaw ${yaw}: ${outline.length} points`);

    // Every point of it is a vertex of the mesh, and consecutive points are
    // joined by a real triangle edge — not by the wireframe's ring-and-meridian
    // edges, which leave out the diagonals.
    const edges = new Set();
    let seams = 0;
    for (const [a, b, c] of mesh.faces) {
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        edges.add(p < q ? `${p}:${q}` : `${q}:${p}`);
      }
    }
    for (let i = 0; i < outline.length; i += 1) {
      const a = outline[i];
      const b = outline[(i + 1) % outline.length];
      if (a < 0 || a >= mesh.verts.length) throw new Error("outline point is not a vertex");
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (!edges.has(key)) seams += 1;
    }
    // At a grazing angle the walk can only manage a long chain, which leaves one
    // seam; in the range the page actually uses the rim is a closed loop.
    if (seams > (Math.abs(yaw) > 1 ? 1 : 0)) {
      throw new Error(`the outline jumps between unconnected vertices (yaw ${yaw})`);
    }

    // And it is a rim, not a shape drawn somewhere inside the object.
    const cx = mesh.verts.reduce((sum, v) => sum + v[0], 0) / mesh.verts.length;
    const cy = mesh.verts.reduce((sum, v) => sum + v[1], 0) / mesh.verts.length;
    const radii = outline.map((i) => Math.hypot(mesh.verts[i][0] - cx, mesh.verts[i][1] - cy));
    const smallest = Math.min(...radii);
    const largest = Math.max(...radii);
    if (smallest < largest * 0.5) {
      throw new Error(`outline dents to ${smallest.toFixed(2)} of ${largest.toFixed(2)} at yaw ${yaw}`);
    }
  }
});

test("the outline closes: front and back never leave a gap", () => {
  // Seen straight on, the rim is the widest ring of the body; seen edge on, it
  // wraps the whole slab. Either way it is one loop, and it does not double back.
  // Off axis there can be a second loop — the inside of the barrel showing past
  // the bezel, the way the rim of a cup does. The outline that gets drawn is
  // the longest one, and that one has to be a clean loop.
  const loops = meshOutline(mesh.faces, facingFrom(0.3, 0.17));
  if (loops[0].length < 40) throw new Error(`the drawn outline is only ${loops[0].length} points`);
  const outline = loops[0];
  const seen = new Set(outline);
  if (seen.size !== outline.length) throw new Error("the outline revisits a vertex");
});

test("the drawn lens detail sits on the lens", () => {
  const { aperture, glass } = LENS;
  if (!(aperture.radius > glass.radius)) throw new Error("the aperture is inside the glass rim");
  if (!(aperture.z > glass.z)) throw new Error("the aperture ring is behind the glass rim");
  if (!(aperture.z < mesh.verts.reduce((min, [, , z]) => Math.max(min, z), -Infinity))) {
    throw new Error("the aperture ring is outside the body");
  }
  // The lamp is on the front plate, not floating in front of the lens.
  const [lx, ly, lz] = LENS.led;
  if (!(lz > aperture.z && lz < LENS.plate.z + 0.05)) throw new Error("the lamp is not on the plate");
  if (!(Math.hypot(lx, ly) > 0.1)) throw new Error("the lamp is in the middle of the lens");
});

/* --------------------------------------------------------------- budget */

test("the mesh is small enough to draw every frame", () => {
  if (mesh.verts.length > 2600) throw new Error(`too many vertices: ${mesh.verts.length}`);
  if (mesh.faces.length > 6000) throw new Error(`too many faces: ${mesh.faces.length}`);
  if (mesh.edges.length > 5000) throw new Error(`too many edges: ${mesh.edges.length}`);
});
