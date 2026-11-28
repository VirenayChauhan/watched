/**
 * Config schema, kept free of Electron imports so it can be unit tested in plain
 * Node (and reused if the shell ever grows a second process).
 */

import type { DesktopConfig } from "./shared";

export const DEFAULT_CONFIG: DesktopConfig = {
  shieldMode: "auto",
  coverAllDisplays: true,
  captureProtection: true,
  blockInput: true,
  notifications: true,
  sensitivity: "balanced",
  openAtLogin: false,
};

const SENSITIVITIES = ["relaxed", "balanced", "strict"] as const;
const MODES = ["auto", "frost", "curtain"] as const;
const BOOLEAN_KEYS = [
  "coverAllDisplays",
  "captureProtection",
  "blockInput",
  "notifications",
  "openAtLogin",
] as const;

/**
 * Never trust the settings file: it is plain JSON on disk that a user (or a
 * corrupted write) can put anything into. Unknown keys are dropped, wrong types
 * fall back to the default.
 */
export function sanitizeConfig(input: unknown, base: DesktopConfig = DEFAULT_CONFIG): DesktopConfig {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ...base };
  const raw = input as Record<string, unknown>;

  const config: DesktopConfig = { ...base };

  if (MODES.includes(raw.shieldMode as (typeof MODES)[number])) {
    config.shieldMode = raw.shieldMode as DesktopConfig["shieldMode"];
  }
  if (SENSITIVITIES.includes(raw.sensitivity as (typeof SENSITIVITIES)[number])) {
    config.sensitivity = raw.sensitivity as DesktopConfig["sensitivity"];
  }
  for (const key of BOOLEAN_KEYS) {
    if (typeof raw[key] === "boolean") config[key] = raw[key] as boolean;
  }

  return config;
}
