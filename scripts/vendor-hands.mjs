// MediaPipe's classic hands solution loads its graph, wasm and model from a
// locateFile() directory. We serve those assets ourselves out of public/ so hand
// control never depends on a third-party CDN — the same rule as the guard's face
// detector, whose wasm is vendored next to these.
//
//   npm run vendor:hands
//
// The files are git-ignored and copied from node_modules on install. They used to
// be copied by the landing build, back when hand control lived on the landing
// page; the console needs them now, so the app owns them.
//
// Copy *everything* the package ships, not a hand-written list. The solution
// needs more than the .wasm: it loads the wasm glue (`*_wasm_bin.js`), the wasm
// `.data` sidecar, the graph (`hands.binarypb`), the packed palm-detection assets
// and the landmark .tflite files. Vendoring only the .wasm leaves the graph
// unable to instantiate, and MediaPipe does not throw for that — `send()` simply
// never resolves, which reads on screen as "0 fps, no hand in frame".
import { cp, mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const src = path.join(root, "node_modules", "@mediapipe", "hands");
const dest = path.join(root, "public", "hands");

/** Package files that are not runtime assets. */
const SKIP = new Set(["README.md", "index.d.ts", "package.json"]);

/** The files the solution cannot start without; a missing one is a real error. */
const REQUIRED = [
  "hands.js",
  "hands.binarypb",
  "hands_solution_packed_assets.data",
  "hands_solution_packed_assets_loader.js",
  "hands_solution_wasm_bin.js",
  "hands_solution_wasm_bin.wasm",
];

if (!existsSync(src)) {
  console.warn("[vendor-hands] @mediapipe/hands is not installed — skipping.");
  process.exit(0);
}

await mkdir(dest, { recursive: true });

const entries = await readdir(src, { withFileTypes: true });
const assets = entries
  .filter((entry) => entry.isFile() && !SKIP.has(entry.name) && !entry.name.startsWith("."))
  .map((entry) => entry.name)
  .sort();

for (const file of assets) {
  await cp(path.join(src, file), path.join(dest, file));
}

const missing = REQUIRED.filter((file) => !existsSync(path.join(dest, file)));
if (missing.length > 0) {
  console.error(`[vendor-hands] the solution is incomplete — missing ${missing.join(", ")}`);
  process.exit(1);
}

console.log(`[vendor-hands] ${assets.length} assets ready in public/hands: ${assets.join(", ")}`);
