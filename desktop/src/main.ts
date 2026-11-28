import {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  screen,
  session as electronSession,
  shell,
  type MenuItemConstructorOptions,
} from "electron";
import path from "node:path";
import { ShieldOverlays } from "./overlays";
import { captureProtectionSupported, shouldWatchdogLift } from "./overlayPlan";
import { DEFAULT_CONFIG, loadConfig, saveConfig } from "./settings";
import { startServer, type ServerHandle } from "./server";
import {
  IPC,
  type DesktopCommand,
  type DesktopConfig,
  type DesktopStatus,
  type Sensitivity,
  type ShieldPayload,
} from "./shared";

const isDev = process.argv.includes("--dev");
const APP_DIR = path.join(__dirname, "..");
const ASSETS = path.join(APP_DIR, "assets");

let guardWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let overlays: ShieldOverlays | null = null;
let runningServer: ServerHandle | null = null;
let config: DesktopConfig = { ...DEFAULT_CONFIG };
let lastSessionCode: string | null = null;
let shieldActiveSince = 0;
let lastFaceAt = 0;
let watchdogTimer: NodeJS.Timeout | null = null;
let sessionSensitivity: Sensitivity = "balanced";

/* ----------------------------------------------------------------- utilities */

function clampInt(value: unknown, min: number, max: number, fallback = 0): number {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

/** The renderer is the only sender, but it is still a network-facing surface. */
export function sanitizeShieldPayload(input: unknown): ShieldPayload | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const sensitivity: Sensitivity =
    raw.sensitivity === "relaxed" || raw.sensitivity === "strict" ? raw.sensitivity : "balanced";
  return {
    active: raw.active !== false,
    faces: clampInt(raw.faces, 0, 32),
    sensitivity,
    triggerAt: clampInt(raw.triggerAt, 1, 8, 2),
    responseMs: raw.responseMs === undefined ? undefined : clampInt(raw.responseMs, 0, 60_000, 0),
    at: typeof raw.at === "string" ? raw.at.slice(0, 40) : new Date().toISOString(),
    sessionCode:
      typeof raw.sessionCode === "string" ? raw.sessionCode.replace(/[^A-Z0-9]/gi, "").slice(0, 12) : undefined,
    reason: typeof raw.reason === "string" ? raw.reason.slice(0, 160) : undefined,
  };
}

function statusPayload(origin: string): DesktopStatus {
  return {
    platform: process.platform,
    osVersion: process.getSystemVersion(),
    appVersion: app.getVersion(),
    serving: runningServer?.serving ?? "bundled",
    origin,
    shieldMode: overlays?.mode ?? "curtain",
    captureProtection: config.captureProtection && captureProtectionSupported(process.platform),
    captureProtectionSupported: captureProtectionSupported(process.platform),
    displays: screen.getAllDisplays().length,
    config,
  };
}

function sendCommand(command: DesktopCommand): void {
  if (guardWindow && !guardWindow.isDestroyed()) {
    guardWindow.webContents.send(IPC.command, command);
  }
}

/* ------------------------------------------------------------------- windows */

function createGuardWindow(origin: string): BrowserWindow {
  const win = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    backgroundColor: "#05070b",
    title: "Watched — Guard",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: isDev,
      // The shield covers this window; if Chromium throttled it we would lose the
      // camera loop and the shield would never lift.
      backgroundThrottling: false,
    },
  });

  win.setContentProtection(config.captureProtection && captureProtectionSupported(process.platform));

  win.once("ready-to-show", () => {
    win.show();
    if (isDev) win.webContents.openDevTools({ mode: "detach" });
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(origin)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 1180,
          height: 900,
          backgroundColor: "#05070b",
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            devTools: isDev,
          },
        },
      };
    }
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(origin)) {
      event.preventDefault();
      if (/^https?:/.test(url)) void shell.openExternal(url);
    }
  });

  win.on("closed", () => {
    guardWindow = null;
  });

  void win.loadURL(`${origin}/guard`);
  return win;
}

function openGuardWindow(origin: string): void {
  if (guardWindow && !guardWindow.isDestroyed()) {
    guardWindow.show();
    guardWindow.focus();
    return;
  }
  guardWindow = createGuardWindow(origin);
}

/* --------------------------------------------------------------------- tray */

function trayImage() {
  const file =
    process.platform === "darwin" ? path.join(ASSETS, "trayTemplate.png") : path.join(ASSETS, "tray.png");
  const image = nativeImage.createFromPath(file);
  if (process.platform === "darwin") image.setTemplateImage(true);
  return image;
}

function refreshTray(origin: string, shielded: boolean, faces = 0): void {
  if (!tray) return;
  tray.setToolTip(
    shielded ? `Watched — shielded (${faces} face${faces === 1 ? "" : "s"})` : "Watched — armed, screen visible",
  );

  const sensitivityItems: MenuItemConstructorOptions[] = (
    ["relaxed", "balanced", "strict"] as const
  ).map((value) => ({
    label: value,
    type: "radio",
    checked: sessionSensitivity === value,
    click: () => {
      sessionSensitivity = value;
      config = saveConfig({ ...config, sensitivity: value });
      sendCommand({ type: "sensitivity", value });
      refreshTray(origin, shielded, faces);
    },
  }));

  const template: MenuItemConstructorOptions[] = [
    {
      label: shielded
        ? `Shielded — ${faces} face${faces === 1 ? "" : "s"} · lift now`
        : "Armed — room is clear",
      enabled: shielded,
      click: () => liftShield("tray"),
    },
    { type: "separator" },
    {
      label: "Shield everything now",
      accelerator: "CommandOrControl+Shift+H",
      click: () => panicShield(),
    },
    {
      label: "Lift shield",
      accelerator: "CommandOrControl+Shift+L",
      enabled: shielded,
      click: () => liftShield("tray"),
    },
    { type: "separator" },
    { label: "Blur when faces ≥", enabled: false },
    ...sensitivityItems,
    {
      label: "Shield style",
      submenu: (["auto", "frost", "curtain"] as const).map((value) => ({
        label: value === "auto" ? "auto (OS best)" : value === "frost" ? "frosted glass" : "opaque curtain",
        type: "radio",
        checked: config.shieldMode === value,
        click: () => applyConfig({ shieldMode: value }),
      })),
    },
    { type: "separator" },
    {
      label: "Cover every display",
      type: "checkbox",
      checked: config.coverAllDisplays,
      click: (item) => applyConfig({ coverAllDisplays: item.checked }),
    },
    {
      label: "Block input while shielded",
      type: "checkbox",
      checked: config.blockInput,
      click: (item) => applyConfig({ blockInput: item.checked }),
    },
    {
      label: captureProtectionSupported(process.platform)
        ? "Block screen capture"
        : "Block screen capture (unsupported here)",
      type: "checkbox",
      checked: config.captureProtection && captureProtectionSupported(process.platform),
      enabled: captureProtectionSupported(process.platform),
      click: (item) => applyConfig({ captureProtection: item.checked }),
    },
    {
      label: "Notifications",
      type: "checkbox",
      checked: config.notifications,
      click: (item) => applyConfig({ notifications: item.checked }),
    },
    {
      label: "Open at login",
      type: "checkbox",
      checked: config.openAtLogin,
      click: (item) => applyConfig({ openAtLogin: item.checked }),
    },
    { type: "separator" },
    { label: "Open guard window", click: () => openGuardWindow(origin) },
    {
      label: lastSessionCode ? `Report for ${lastSessionCode}` : "Session report",
      enabled: Boolean(lastSessionCode),
      click: () => {
        if (!lastSessionCode) return;
        void shell.openExternal(`${origin}/report/${lastSessionCode}`);
      },
    },
    { label: "Watched is watching this device only", enabled: false },
    { type: "separator" },
    { label: "Quit Watched", accelerator: "CommandOrControl+Q", role: "quit" },
  ];

  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function applyConfig(patch: Partial<DesktopConfig>): DesktopConfig {
  config = saveConfig({ ...config, ...patch });
  sessionSensitivity = config.sensitivity;

  overlays?.updateOptions({
    requestedMode: config.shieldMode,
    coverAllDisplays: config.coverAllDisplays,
    blockInput: config.blockInput,
    captureProtection: config.captureProtection && captureProtectionSupported(process.platform),
  });
  guardWindow?.setContentProtection(config.captureProtection && captureProtectionSupported(process.platform));
  try {
    app.setLoginItemSettings({ openAtLogin: config.openAtLogin });
  } catch {
    /* not every platform lets a dev build do this */
  }
  sendCommand({ type: "config", config });
  refreshTray(runningServer?.origin ?? "", overlays?.isVisible ?? false);
  return config;
}

/* -------------------------------------------------------------------- shield */

function notifyShield(payload: ShieldPayload): void {
  if (!config.notifications) return;
  if (guardWindow?.isFocused()) return;
  if (!Notification.isSupported()) return;
  new Notification({
    title: payload.reason === "panic" ? "Watched shielded your screen" : "Shoulder-surfer detected",
    body: `${payload.faces} face${payload.faces === 1 ? "" : "s"} in frame · ${
      payload.responseMs !== undefined ? `${payload.responseMs}ms to blur` : payload.sensitivity
    } · every app on ${overlays?.displayCount ?? 1} display${(overlays?.displayCount ?? 1) === 1 ? "" : "s"} covered`,
    silent: false,
  }).show();
}

function engageShield(payload: ShieldPayload): void {
  overlayShield(payload);
  shieldActiveSince = Date.now();
  lastFaceAt = Date.now();
  if (payload.sessionCode) lastSessionCode = payload.sessionCode;
  notifyShield(payload);
  refreshTray(runningServer?.origin ?? "", true, payload.faces);
}

function overlayShield(payload: ShieldPayload): void {
  overlays?.show(payload);
}

function panicShield(): void {
  const payload: ShieldPayload = {
    active: true,
    faces: 0,
    sensitivity: sessionSensitivity,
    triggerAt: 1,
    at: new Date().toISOString(),
    sessionCode: lastSessionCode ?? undefined,
    reason: "panic",
  };
  overlayShield(payload);
  shieldActiveSince = Date.now();
  lastFaceAt = Date.now();
  // The renderer owns the audit trail, so tell it to log the incident too.
  sendCommand({ type: "panic", source: "shortcut" });
  refreshTray(runningServer?.origin ?? "", true, 0);
}

function liftShield(source: "overlay" | "tray" | "shortcut"): void {
  overlays?.hide();
  shieldActiveSince = 0;
  sendCommand({ type: "lift", source, logged: true });
  refreshTray(runningServer?.origin ?? "", false);
}

function startWatchdog(): void {
  if (watchdogTimer) return;
  watchdogTimer = setInterval(() => {
    if (!overlays?.isVisible) return;
    if (
      shouldWatchdogLift({
        activeSince: shieldActiveSince,
        lastFaceAt,
        now: Date.now(),
      })
    ) {
      // Never leave someone locked out of their own machine.
      liftShield("shortcut");
      if (config.notifications && Notification.isSupported()) {
        new Notification({
          title: "Watched lifted the shield",
          body: "Five minutes with no fresh face data — the curtain is down. Check the camera.",
        }).show();
      }
    }
  }, 15_000);
}

/* ---------------------------------------------------------------------- menu */

function buildAppMenu(origin: string): void {
  const template: MenuItemConstructorOptions[] = [
    ...(process.platform === "darwin"
      ? ([{ role: "appMenu" }] as MenuItemConstructorOptions[])
      : []),
    {
      label: "Watched",
      submenu: [
        { label: "Open guard window", click: () => openGuardWindow(origin) },
        { type: "separator" },
        { label: "Shield everything now", accelerator: "CommandOrControl+Shift+H", click: panicShield },
        { label: "Lift shield", accelerator: "CommandOrControl+Shift+L", click: () => liftShield("shortcut") },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    { role: "editMenu" },
    { role: "windowMenu" },
    ...(isDev
      ? ([
          {
            label: "Developer",
            submenu: [
              { role: "reload" },
              { role: "forceReload" },
              { role: "toggleDevTools" },
            ],
          },
        ] as MenuItemConstructorOptions[])
      : []),
    {
      label: "Help",
      submenu: [
        {
          label: "How the shield works",
          click: () => void shell.openExternal("https://github.com/VirenayChauhan/watched#readme"),
        },
        { label: "What this cannot protect", click: () => void shell.openExternal(`${origin}/#how`) },
        { type: "separator" },
        { label: `Version ${app.getVersion()}`, enabled: false },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ----------------------------------------------------------------------- ipc */

function registerIpc(origin: string): void {
  ipcMain.handle(IPC.status, () => statusPayload(origin));

  ipcMain.handle(IPC.getConfig, () => config);

  ipcMain.handle(IPC.setConfig, (_event, patch: unknown) => {
    const safe: Partial<DesktopConfig> = {};
    if (patch && typeof patch === "object") {
      const raw = patch as Record<string, unknown>;
      if (raw.shieldMode === "auto" || raw.shieldMode === "frost" || raw.shieldMode === "curtain") {
        safe.shieldMode = raw.shieldMode;
      }
      for (const key of ["coverAllDisplays", "captureProtection", "blockInput", "notifications", "openAtLogin"] as const) {
        if (typeof raw[key] === "boolean") safe[key] = raw[key] as boolean;
      }
      if (raw.sensitivity === "relaxed" || raw.sensitivity === "balanced" || raw.sensitivity === "strict") {
        safe.sensitivity = raw.sensitivity;
      }
    }
    return applyConfig(safe);
  });

  ipcMain.handle(IPC.arm, (_event, payload: unknown) => {
    const clean = sanitizeShieldPayload(payload);
    if (!clean) return;
    if (!clean.active) {
      overlays?.hide();
      refreshTray(origin, false);
      return;
    }
    if (clean.sessionCode) lastSessionCode = clean.sessionCode;
    lastFaceAt = Date.now();
    if (clean.sensitivity !== sessionSensitivity) {
      sessionSensitivity = clean.sensitivity;
      config = saveConfig({ ...config, sensitivity: clean.sensitivity });
    }
    engageShield(clean);
  });

  ipcMain.handle(IPC.lift, () => {
    liftShield("overlay");
  });

  // "Shield everything now" from inside the app, same path as the tray item.
  ipcMain.handle(IPC.panic, () => {
    panicShield();
  });

  ipcMain.handle(IPC.notify, (_event, payload: unknown) => {
    if (!config.notifications || !Notification.isSupported()) return;
    const raw = (payload ?? {}) as Record<string, unknown>;
    const title = typeof raw.title === "string" ? raw.title.slice(0, 80) : "Watched";
    const body = typeof raw.body === "string" ? raw.body.slice(0, 200) : "";
    new Notification({ title, body }).show();
  });

  // Overlay window asks to come down.
  ipcMain.on(IPC.overlayLift, () => {
    liftShield("overlay");
  });

  ipcMain.on(IPC.overlayReady, () => {
    /* pre-warm handshake; nothing to do */
  });
}

/* ----------------------------------------------------------------- bootstrap */

async function bootstrap(): Promise<void> {
  config = loadConfig();
  sessionSensitivity = config.sensitivity;

  let origin = "";
  try {
    runningServer = await startServer({ appDir: APP_DIR, resourcesPath: process.resourcesPath });
    origin = runningServer.origin;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    dialog.showErrorBox("Watched could not start its local server", message);
    app.quit();
    return;
  }

  // Camera is the entire point of the app; scope every other capability away.
  const ses = electronSession.defaultSession;
  ses.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const requestingUrl = details?.requestingUrl ?? "";
    const ours = requestingUrl.startsWith(origin);
    callback(ours && (permission === "media" || permission === "notifications" || permission === "clipboard-sanitized-write"));
  });
  ses.setPermissionCheckHandler((_contents, permission, requestingOrigin) => {
    return permission === "media" && requestingOrigin.startsWith(origin);
  });

  overlays = new ShieldOverlays({
    requestedMode: config.shieldMode,
    coverAllDisplays: config.coverAllDisplays,
    blockInput: config.blockInput,
    captureProtection: config.captureProtection && captureProtectionSupported(process.platform),
    preloadPath: path.join(__dirname, "overlay-preload.js"),
    htmlPath: path.join(__dirname, "overlay", "shield.html"),
  });
  overlays.prepare();

  registerIpc(origin);
  buildAppMenu(origin);
  openGuardWindow(origin);

  tray = new Tray(trayImage());
  refreshTray(origin, false);

  try {
    globalShortcut.register("CommandOrControl+Shift+H", panicShield);
    globalShortcut.register("CommandOrControl+Shift+L", () => {
      if (overlays?.isVisible) liftShield("shortcut");
    });
  } catch (error) {
    console.warn("[watched] global shortcuts unavailable", error);
  }

  startWatchdog();

  try {
    app.setLoginItemSettings({ openAtLogin: config.openAtLogin });
  } catch {
    /* unsupported in some environments */
  }

  screen.on("display-metrics-changed", () => {
    if (overlays?.isVisible) refreshTray(origin, true);
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (guardWindow) {
      if (guardWindow.isMinimized()) guardWindow.restore();
      guardWindow.show();
      guardWindow.focus();
    }
  });

  app.whenReady().then(bootstrap).catch((error) => {
    dialog.showErrorBox("Watched failed to start", String(error));
    app.quit();
  });

  app.on("activate", () => {
    if (!guardWindow && runningServer) openGuardWindow(runningServer.origin);
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", () => {
    if (watchdogTimer) clearInterval(watchdogTimer);
    globalShortcut.unregisterAll();
    overlays?.dispose();
    runningServer?.stop();
  });
}
