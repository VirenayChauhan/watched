#!/usr/bin/env node
/**
 * Render the hero canvas to PNGs, headlessly.
 *
 * There is no browser and no display in a lot of the places this gets worked
 * on, and a canvas cannot be reviewed from the DOM. This bundles the same
 * `drawScene()` the page runs, points it at a Skia canvas, and writes the
 * scroll states out as images — so the geometry can actually be looked at.
 *
 *     npm i -D @napi-rs/canvas   # once; it is not a dependency of the app
 *     npm run render:preview
 *
 * Output lands in `landing/preview/` (git-ignored).
 */
import { build } from "esbuild";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

let createCanvas;
try {
  ({ createCanvas } = await import("@napi-rs/canvas"));
} catch {
  console.error(
    "This needs a canvas to draw into: npm i -D @napi-rs/canvas\n" +
      "(skipped, nothing rendered)",
  );
  process.exit(1);
}

// The scene is TypeScript with extensionless imports; bundle it for Node.
const bundleDir = await mkdtemp(join(tmpdir(), "watched-preview-"));
const bundlePath = join(bundleDir, "scene.mjs");
await build({
  entryPoints: [join(root, "src", "site", "scene.ts")],
  bundle: true,
  format: "esm",
  outfile: bundlePath,
  logLevel: "warning",
});
const { buildCamera, drawScene } = await import(pathToFileURL(bundlePath).href);

const WIDTH = 1200;
const HEIGHT = 780;
const camera = buildCamera();

/** `--p` and the time the sway is at, per state. */
const states = [
  ["01-rest", 0.0, 0.0],
  ["02-turn", 0.35, 1.4],
  ["03-outline", 0.62, 2.2],
  ["04-lattice", 0.95, 3.0],
  ["01-rest-light", 0.0, 0.0, "light"],
  ["02-turn-light", 0.35, 1.4, "light"],
  ["03-outline-light", 0.62, 2.2, "light"],
];

const outputDir = resolve(root, "preview");
await mkdir(outputDir, { recursive: true });

for (const [name, progress, time, theme = "dark"] of states) {
  const layer = createCanvas(WIDTH, HEIGHT);
  drawScene(layer.getContext("2d"), camera, {
    width: WIDTH,
    height: HEIGHT,
    progress,
    time,
    tiltX: 0,
    tiltY: 0,
    theme,
  });

  // The canvas is transparent; put it on the page's own background.
  const out = createCanvas(WIDTH, HEIGHT);
  const ctx = out.getContext("2d");
  ctx.fillStyle = theme === "light" ? "#f2f1ec" : "#050507";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const haze = ctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.55, 0, WIDTH / 2, HEIGHT * 0.55, WIDTH * 0.6);
  haze.addColorStop(0, theme === "light" ? "rgba(96, 122, 220, 0.10)" : "rgba(40, 62, 140, 0.18)");
  haze.addColorStop(1, theme === "light" ? "rgba(242, 241, 236, 0)" : "rgba(5, 5, 7, 0)");
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.drawImage(layer, 0, 0);

  const target = join(outputDir, `${name}.png`);
  await writeFile(target, out.toBuffer("image/png"));
  console.log(`wrote ${target}  (progress ${progress})`);
}
