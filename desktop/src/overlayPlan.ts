/**
 * Overlay planning — the only non-trivial decision in the native layer, kept pure
 * so it can be unit tested without a display (there is no display in CI, and no
 * display in the sandbox this was written in either).
 */

import type { ShieldMode } from "./shared";

export interface DisplayLike {
  id: number;
  bounds: { x: number; y: number; width: number; height: number };
  primary?: boolean;
}

export interface OverlayPlan {
  displayId: number;
  bounds: { x: number; y: number; width: number; height: number };
  mode: ShieldMode;
  /** True when the OS can blur what is behind the window (macOS vibrancy, Win11 acrylic). */
  frosted: boolean;
}

export interface PlanOptions {
  requested: ShieldMode | "auto";
  coverAllDisplays: boolean;
  /** process.platform */
  platform: string;
  /** process.getSystemVersion(), e.g. "10.0.22631" on Windows 11 */
  osVersion: string;
}

/**
 * Windows' acrylic backdrop needs Windows 11 22H2 (build 22621) or newer. On
 * anything older a "transparent" window shows the desktop *through* the shield,
 * which would be worse than no shield at all — so we fall back to a solid curtain.
 */
export function windowsSupportsAcrylic(osVersion: string): boolean {
  const build = Number(osVersion.split(".").pop());
  return Number.isFinite(build) && build >= 22621;
}

export function resolveShieldMode(
  requested: ShieldMode | "auto",
  platform: string,
  osVersion: string,
): ShieldMode {
  const canFrost =
    platform === "darwin" || (platform === "win32" && windowsSupportsAcrylic(osVersion));
  if (requested === "curtain") return "curtain";
  // Explicitly asking for frost on a compositor that cannot blur would leave a
  // transparent window with the desktop showing through. Fall back to opaque.
  return canFrost ? "frost" : "curtain";
}

export function planOverlays(displays: DisplayLike[], options: PlanOptions): OverlayPlan[] {
  const mode = resolveShieldMode(options.requested, options.platform, options.osVersion);
  const chosen = options.coverAllDisplays
    ? displays
    : displays.filter((display) => display.primary).slice(0, 1);

  // A single-display machine with no primary flag still has to get a shield.
  const fallback = chosen.length === 0 ? displays.slice(0, 1) : chosen;

  return fallback.map((display) => ({
    displayId: display.id,
    bounds: { ...display.bounds },
    mode,
    frosted: mode === "frost",
  }));
}

/** Capture protection is an OS feature, not a promise we can keep everywhere. */
export function captureProtectionSupported(platform: string): boolean {
  return platform === "darwin" || platform === "win32";
}

/**
 * Safety valve: a shield that cannot be lifted would be a hostage situation, so
 * the main process force-lifts after this long with no fresh face data.
 */
export const SHIELD_WATCHDOG_MS = 5 * 60 * 1000;

export function shouldWatchdogLift(state: {
  activeSince: number;
  lastFaceAt: number;
  now: number;
  timeoutMs?: number;
}): boolean {
  const timeout = state.timeoutMs ?? SHIELD_WATCHDOG_MS;
  if (state.activeSince <= 0) return false;
  return state.now - Math.max(state.activeSince, state.lastFaceAt) > timeout;
}
