#!/usr/bin/env node
/**
 * Build the landing page and drop it into this app's public/ folder.
 *
 * The landing page used to be its own Vercel project with its own link. It is
 * now the front door of the product deployment: `public/index.html` is served at
 * `/` by a rewrite in next.config.ts, and `/guard`, `/room` and `/report/*` stay
 * exactly where they were. One site, one link, no cross-origin hop.
 *
 * The files are generated, not committed: `landing/dist` is git-ignored and so are
 * the copies below. `npm run build` (which Vercel runs) calls this first.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const landing = join(root, "landing");
const dist = join(landing, "dist");
const pub = join(root, "public");

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) {
    console.error(`\nlanding build failed: ${command} ${args.join(" ")}`);
    process.exit(result.status ?? 1);
  }
}

if (!existsSync(join(landing, "package.json"))) {
  console.error("no landing/package.json — nothing to build");
  process.exit(1);
}

// Its own dependencies (React 19, Vite, MediaPipe hands). `install` rather than
// `ci` so a warm node_modules is left alone; the lockfile is not rewritten.
run("npm", ["install", "--no-package-lock", "--no-audit", "--no-fund"], landing);

// The landing build also runs its two suites (geometry + gestures), so a broken
// hero fails the product build instead of shipping.
run("npm", ["run", "build"], landing);

if (!existsSync(join(dist, "index.html"))) {
  console.error("landing/dist/index.html is missing after the build");
  process.exit(1);
}

mkdirSync(pub, { recursive: true });

// index.html at the root of public/ is the front door; assets/ and hands/ are
// what it asks for. Market team keeps its own static page.
for (const file of ["index.html", "marketeam.html"]) {
  const from = join(dist, file);
  if (existsSync(from)) cpSync(from, join(pub, file));
}

for (const dir of ["assets", "hands"]) {
  const from = join(dist, dir);
  const to = join(pub, dir);
  if (!existsSync(from)) continue;
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}

console.log("landing page built into public/ — served at / by next.config.ts");
