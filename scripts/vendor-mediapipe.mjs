// MediaPipe's classic face-detection solution loads its wasm + model from a
// locateFile() directory. We serve those assets ourselves out of /public so the
// detector never depends on a third-party CDN at demo time (airplane-mode safe).
import { cp, mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const src = path.join(root, "node_modules", "@mediapipe", "face_detection");
const dest = path.join(root, "public", "mediapipe");

const REQUIRED = [
  "face_detection.js",
  "face_detection_short_range.tflite",
  "face_detection_short.binarypb",
  "face_detection_solution_simd_wasm_bin.js",
  "face_detection_solution_simd_wasm_bin.wasm",
  "face_detection_solution_simd_wasm_bin.data",
  "face_detection_solution_wasm_bin.js",
  "face_detection_solution_wasm_bin.wasm",
  "face_detection_solution_wasm_bin.data",
];

if (!existsSync(src)) {
  console.warn("[vendor-mediapipe] @mediapipe/face_detection not installed — skipping.");
  process.exit(0);
}

await mkdir(dest, { recursive: true });
for (const file of REQUIRED) {
  const from = path.join(src, file);
  if (!existsSync(from)) {
    console.warn(`[vendor-mediapipe] missing ${file}`);
    continue;
  }
  await cp(from, path.join(dest, file));
}

const files = await readdir(dest);
console.log(
  `[vendor-mediapipe] ${files.length} assets ready in public/mediapipe ` +
    `(${files.filter((f) => f.endsWith(".wasm") || f.endsWith(".tflite")).join(", ")})`,
);
