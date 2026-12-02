import { app } from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { DesktopConfig } from "./shared";
import { DEFAULT_CONFIG, sanitizeConfig } from "./settingsSchema";

export { DEFAULT_CONFIG, sanitizeConfig };

function configPath(): string {
  return path.join(app.getPath("userData"), "desktop-config.json");
}

export function loadConfig(): DesktopConfig {
  try {
    return sanitizeConfig(JSON.parse(readFileSync(configPath(), "utf8")));
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveConfig(config: DesktopConfig): DesktopConfig {
  const clean = sanitizeConfig(config);
  try {
    mkdirSync(path.dirname(configPath()), { recursive: true });
    writeFileSync(configPath(), `${JSON.stringify(clean, null, 2)}\n`, "utf8");
  } catch (error) {
    console.error("[watched] could not persist desktop config", error);
  }
  return clean;
}
