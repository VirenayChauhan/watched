// MediaPipe's classic hands solution loads its wasm + model from a locateFile()
// directory. We serve those assets ourselves out of public/ so hand control
// never depends on a third-party CDN — the same rule as the guard's face
// detector in the app root.
//
//   npm run vendor:hands
//
// The files are git-ignored and copied from node_modules on install.
import { cp, mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const src = path.join(root, "node_modules", "@mediapipe", "hands");
const dest = path.join(root, "public", "hands");

const REQUIRED = [
  "hands.js",
  "hands.binarypb",
  "hands_solution_packed_assets.data",
  "hands_solution_packed_assets_loader.js",
  "hands_solution_simd_wasm_bin.wasm",
  "hands_solution_wasm_bin.wasm",
];

if (!existsSync(src)) {
  console.warn("[vendor-hands] @mediapipe/hands is not installed — skipping.");
  process.exit(0);
}

await mkdir(dest, { recursive: true });
for (const file of REQUIRED) {
  const from = path.join(src, file);
  if (!existsSync(from)) {
    console.warn(`[vendor-hands] missing ${file}`);
    continue;
  }
  await cp(from, path.join(dest, file));
}

const files = await readdir(dest);
const biggest = files.filter((name) => name.endsWith(".wasm") || name.endsWith(".data"));
console.log(`[vendor-hands] ${files.length} assets ready in public/hands (${biggest.join(", ")})`);
