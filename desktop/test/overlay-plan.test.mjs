/**
 * The native layer cannot be launched in CI (there is no display), so every
 * decision it makes before touching Electron is a pure function and gets tested
 * here: which displays get a curtain, whether the OS can actually blur, whether
 * a "frosted" request would leave the desktop visible, and how bad settings JSON
 * is coerced back into shape.
 *
 * Run with: npm test   (in desktop/)
 */
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  captureProtectionSupported,
  planOverlays,
  resolveShieldMode,
  SHIELD_WATCHDOG_MS,
  shouldWatchdogLift,
  windowsSupportsAcrylic,
} from "../src/overlayPlan.ts";
import { buildServerEnv, findBundledServer, resolveUrlKind } from "../src/server.ts";
import { DEFAULT_CONFIG, sanitizeConfig } from "../src/settingsSchema.ts";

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

function eq(actual, expected, label = "") {
  if (actual !== expected) throw new Error(`${label} expected ${expected}, got ${actual}`);
}

const mac = { platform: "darwin", osVersion: "14.4.1" };
const win11 = { platform: "win32", osVersion: "10.0.22631" };
const win10 = { platform: "win32", osVersion: "10.0.19045" };
const linux = { platform: "linux", osVersion: "6.8.0" };

const laptop = {
  id: 1,
  bounds: { x: 0, y: 0, width: 1728, height: 1117 },
  primary: true,
};
const external = {
  id: 2,
  bounds: { x: 1728, y: 0, width: 2560, height: 1440 },
  primary: false,
};

const plan = (displays, opts) =>
  planOverlays(displays, {
    requested: "auto",
    coverAllDisplays: true,
    platform: mac.platform,
    osVersion: mac.osVersion,
    ...opts,
  });

console.log("\nwatched · desktop overlay plan\n");

test("one display, everything clear: only the primary gets a curtain", () => {
  const result = plan([laptop, external], { coverAllDisplays: false });
  eq(result.length, 1, "count");
  eq(result[0].displayId, 1, "primary display");
});

test("cover-every-display really covers every display, at native bounds", () => {
  const result = plan([laptop, external], { coverAllDisplays: true });
  eq(result.length, 2, "count");
  const second = result.find((entry) => entry.displayId === 2);
  eq(second.bounds.width, 2560, "external width");
  eq(second.bounds.x, 1728, "external offset");
});

test("a returned copy of bounds cannot mutate screen state", () => {
  const result = plan([laptop], { coverAllDisplays: false });
  result[0].bounds.width = 1;
  eq(laptop.bounds.width, 1728, "source untouched");
});

test("no primary flag (some Linux rigs): still shields the first display", () => {
  const result = plan([{ ...laptop, primary: false }], { coverAllDisplays: false });
  eq(result.length, 1);
});

test("display hot-plug while shielded re-plans cleanly", () => {
  eq(plan([laptop], { coverAllDisplays: true }).length, 1, "before");
  eq(plan([laptop, external], { coverAllDisplays: true }).length, 2, "after");
});

test("macOS auto → frosted glass (vibrancy blurs whatever is behind)", () => {
  eq(resolveShieldMode("auto", mac.platform, mac.osVersion), "frost");
});

test("Windows 11 22H2+ auto → acrylic", () => {
  eq(windowsSupportsAcrylic(win11.osVersion), true);
  eq(resolveShieldMode("auto", win11.platform, win11.osVersion), "frost");
});

test("Windows 10 auto → opaque curtain (no acrylic, so no see-through shield)", () => {
  eq(windowsSupportsAcrylic(win10.osVersion), false);
  eq(resolveShieldMode("auto", win10.platform, win10.osVersion), "curtain");
});

test("Linux auto → opaque curtain", () => {
  eq(resolveShieldMode("auto", linux.platform, linux.osVersion), "curtain");
});

test("explicit frost on Linux is downgraded — a transparent window would show the desktop", () => {
  eq(resolveShieldMode("frost", linux.platform, linux.osVersion), "curtain");
  eq(resolveShieldMode("frost", win10.platform, win10.osVersion), "curtain");
});

test("explicit curtain on macOS stays opaque", () => {
  eq(resolveShieldMode("curtain", mac.platform, mac.osVersion), "curtain");
});

test("frosted flag matches the resolved mode", () => {
  const macPlan = plan([laptop], { platform: mac.platform, osVersion: mac.osVersion });
  eq(macPlan[0].frosted, true);
  eq(macPlan[0].mode, "frost");
  const linuxPlan = plan([laptop], { platform: linux.platform, osVersion: linux.osVersion });
  eq(linuxPlan[0].frosted, false);
});

test("capture protection is claimed only where the OS provides it", () => {
  eq(captureProtectionSupported("darwin"), true);
  eq(captureProtectionSupported("win32"), true);
  eq(captureProtectionSupported("linux"), false);
});

test("watchdog never lifts a shield that is not up", () => {
  eq(shouldWatchdogLift({ activeSince: 0, lastFaceAt: 0, now: 10_000_000 }), false);
});

test("watchdog leaves a fresh shield alone", () => {
  const now = 1_000_000;
  eq(shouldWatchdogLift({ activeSince: now - 30_000, lastFaceAt: now - 1_000, now }), false);
});

test("watchdog lifts after five silent minutes (nobody gets locked out of their own machine)", () => {
  const now = 10 * SHIELD_WATCHDOG_MS;
  eq(shouldWatchdogLift({ activeSince: now - SHIELD_WATCHDOG_MS - 1000, lastFaceAt: now - SHIELD_WATCHDOG_MS - 1000, now }), true);
});

test("recent face traffic keeps a long shield alive", () => {
  const now = 10 * SHIELD_WATCHDOG_MS;
  eq(shouldWatchdogLift({ activeSince: now - SHIELD_WATCHDOG_MS * 3, lastFaceAt: now - 60_000, now }), false);
});

console.log("\nwatched · desktop config\n");

test("missing file / empty object → defaults", () => {
  eq(sanitizeConfig(null).shieldMode, DEFAULT_CONFIG.shieldMode);
  eq(sanitizeConfig({}).coverAllDisplays, DEFAULT_CONFIG.coverAllDisplays);
});

test("bad enum values fall back instead of disabling the shield", () => {
  eq(sanitizeConfig({ shieldMode: "glass" }).shieldMode, DEFAULT_CONFIG.shieldMode);
  eq(sanitizeConfig({ sensitivity: 7 }).sensitivity, "balanced");
});

test("strings are never accepted for booleans", () => {
  eq(sanitizeConfig({ blockInput: "false" }).blockInput, true);
  eq(sanitizeConfig({ captureProtection: 0 }).captureProtection, true);
});

test("partial settings merge onto defaults", () => {
  const result = sanitizeConfig({ sensitivity: "strict", coverAllDisplays: false });
  eq(result.sensitivity, "strict");
  eq(result.coverAllDisplays, false);
  eq(result.shieldMode, DEFAULT_CONFIG.shieldMode);
});

test("unknown keys are dropped", () => {
  const result = sanitizeConfig({ evil: "rm -rf", shieldMode: "curtain" });
  eq("evil" in result, false);
  eq(result.shieldMode, "curtain");
});

console.log("\nwatched · bundled server\n");

test("WATCHED_URL on loopback is treated as a dev server", () => {
  eq(resolveUrlKind("http://localhost:3000"), "dev");
  eq(resolveUrlKind("http://127.0.0.1:43117/"), "dev");
  eq(resolveUrlKind("https://watched-zeta.vercel.app"), "remote");
});

test("the bundled server runs on Electron's own Node, on loopback, without telemetry", () => {
  const env = buildServerEnv({ PATH: "/usr/bin" }, 43117);
  eq(env.ELECTRON_RUN_AS_NODE, "1");
  eq(env.PORT, "43117");
  eq(env.HOSTNAME, "127.0.0.1");
  eq(env.NEXT_TELEMETRY_DISABLED, "1");
  eq(env.PATH, "/usr/bin");
});

test("no bundled server + no WATCHED_URL is a clear error, not a blank window", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "watched-"));
  try {
    eq(findBundledServer(dir, path.join(dir, "resources")), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

console.log(
  failures.length === 0
    ? `\n\x1b[32m${passed}/${passed} desktop checks passed\x1b[0m\n`
    : `\n\x1b[31m${failures.length} failed\x1b[0m: ${failures.join(", ")}\n`,
);

process.exit(failures.length === 0 ? 0 : 1);
