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

function run(command, args, cwd, env = process.env) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    console.error(`\nlanding build failed: ${command} ${args.join(" ")}`);
    process.exit(result.status ?? 1);
  }
}

if (!existsSync(join(landing, "package.json"))) {
  console.error("no landing/package.json — nothing to build");
  process.exit(1);
}

// Its own dependencies: React 19 in `dependencies`, Vite and TypeScript in
// `devDependencies`. Vercel runs builds with NODE_ENV=production, which makes npm
// skip devDependencies by default — and then `tsc` cannot find `vite/client`. Both
// flags below are load-bearing for that reason.
run("npm", ["install", "--include=dev", "--no-package-lock", "--no-audit", "--no-fund"], landing, {
  ...process.env,
  NODE_ENV: "development",
});

// The landing build also runs its two suites (geometry + gestures), so a broken
// hero fails the product build instead of shipping. Built as a production bundle
// even though the install above ran in development mode.
run("npm", ["run", "build"], landing, { ...process.env, NODE_ENV: "production" });

if (!existsSync(join(dist, "index.html"))) {
  console.error("landing/dist/index.html is missing after the build");
  process.exit(1);
}

mkdirSync(pub, { recursive: true });

// index.html at the root of public/ is the front door and assets/ is what it asks
// for. Market team keeps its own static page. (The hand model is not copied here:
// it belongs to the app now, vendored by scripts/vendor-hands.mjs, because the
// guard console is what uses it.)
for (const file of ["index.html", "marketeam.html"]) {
  const from = join(dist, file);
  if (existsSync(from)) cpSync(from, join(pub, file));
}

for (const dir of ["assets"]) {
  const from = join(dist, dir);
  const to = join(pub, dir);
  if (!existsSync(from)) continue;
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}

console.log("landing page built into public/ — served at / by next.config.ts");
