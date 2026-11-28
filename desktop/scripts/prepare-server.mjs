/**
 * Bundle the Next app's standalone server into desktop/app-server so the desktop
 * build runs offline, from a loopback port, with no `next` CLI anywhere.
 *
 * Run with: npm run prepare:server   (in desktop/)
 */
import { spawnSync } from "node:child_process";
import { cp, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.join(here, "..");
const repoRoot = path.join(desktopDir, "..");
const standalone = path.join(repoRoot, ".next", "standalone");
const target = path.join(desktopDir, "app-server");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

function run(args, options) {
  const result = spawnSync(npm, args, { stdio: "inherit", ...options });
  if (result.error) {
    console.error(`[prepare] ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`[prepare] \`npm ${args.join(" ")}\` failed with ${result.status}`);
    process.exit(result.status ?? 1);
  }
}

async function dirSize(dir) {
  let total = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += await dirSize(full);
    else total += (await stat(full)).size;
  }
  return total;
}

console.log("[prepare] building the web app with NEXT_OUTPUT=standalone …");
run(["run", "build"], {
  cwd: repoRoot,
  env: { ...process.env, NEXT_OUTPUT: "standalone", NEXT_TELEMETRY_DISABLED: "1" },
});

const entry = path.join(standalone, "server.js");
try {
  await stat(entry);
} catch {
  console.error(
    `[prepare] ${entry} is missing. Check that next.config.ts still sets output: "standalone" for NEXT_OUTPUT=standalone.`,
  );
  process.exit(1);
}

console.log("[prepare] copying standalone server …");
await rm(target, { recursive: true, force: true });
await cp(standalone, target, { recursive: true });
await cp(path.join(repoRoot, ".next", "static"), path.join(target, ".next", "static"), {
  recursive: true,
});
await cp(path.join(repoRoot, "public"), path.join(target, "public"), { recursive: true });

const bytes = await dirSize(target);
await writeFile(
  path.join(target, "BUILD.json"),
  `${JSON.stringify(
    {
      builtAt: new Date().toISOString(),
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      bytes,
    },
    null,
    2,
  )}\n`,
  "utf8",
);

console.log(
  `[prepare] done — desktop/app-server (${(bytes / 1024 / 1024).toFixed(1)} MB). ` +
    "The shell boots this on a loopback port with Electron's bundled Node.",
);
