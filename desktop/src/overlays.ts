import { BrowserWindow, screen } from "electron";
import { IPC, type OverlayState, type ShieldMode, type ShieldPayload } from "./shared";
import { planOverlays, type OverlayPlan } from "./overlayPlan";

export interface OverlayOptions {
  requestedMode: ShieldMode | "auto";
  coverAllDisplays: boolean;
  blockInput: boolean;
  captureProtection: boolean;
  preloadPath: string;
  htmlPath: string;
}

/**
 * The native shield.
 *
 * One frameless, always-on-top window per display, sitting at the screen-saver
 * level so it covers fullscreen apps too. Windows are *pre-warmed* and only
 * hidden between incidents: creating a fullscreen window takes 100–300ms, which
 * is exactly the budget the whole product is built around.
 */
export class ShieldOverlays {
  private windows = new Map<number, BrowserWindow>();
  private plan: OverlayPlan[] = [];
  private state: ShieldPayload | null = null;
  private visible = false;
  private options: OverlayOptions;

  constructor(options: OverlayOptions) {
    this.options = options;
  }

  get isVisible(): boolean {
    return this.visible;
  }

  get displayCount(): number {
    return this.plan.length;
  }

  get mode(): ShieldMode {
    return this.plan[0]?.mode ?? "curtain";
  }

  /** Build the (hidden) windows up front so the first intrusion is as fast as the tenth. */
  prepare(): void {
    this.rebuild();
    screen.on("display-added", () => this.onDisplaysChanged());
    screen.on("display-removed", () => this.onDisplaysChanged());
    screen.on("display-metrics-changed", () => this.onDisplaysChanged());
  }

  updateOptions(patch: Partial<OverlayOptions>): void {
    const needsRebuild =
      (patch.requestedMode !== undefined && patch.requestedMode !== this.options.requestedMode) ||
      (patch.coverAllDisplays !== undefined && patch.coverAllDisplays !== this.options.coverAllDisplays);
    this.options = { ...this.options, ...patch };
    if (needsRebuild) this.rebuild();
    if (this.visible) {
      this.broadcast();
      this.applyVisibility();
    }
  }

  show(state: ShieldPayload): void {
    this.state = state;
    if (this.plan.length === 0) this.rebuild();
    this.visible = true;
    this.broadcast();
    this.applyVisibility();
  }

  refreshState(state: ShieldPayload): void {
    this.state = state;
    this.broadcast();
  }

  private overlayState(): OverlayState | null {
    if (!this.state) return null;
    return {
      ...this.state,
      mode: this.mode,
      displays: this.plan.length,
      captureProtected: this.options.captureProtection,
    };
  }

  private broadcast(): void {
    const state = this.overlayState();
    if (!state) return;
    for (const win of this.windows.values()) {
      if (!win.isDestroyed()) win.webContents.send(IPC.overlayState, state);
    }
  }

  hide(): void {
    this.visible = false;
    for (const win of this.windows.values()) {
      if (!win.isDestroyed()) win.hide();
    }
  }

  dispose(): void {
    for (const win of this.windows.values()) {
      if (!win.isDestroyed()) win.destroy();
    }
    this.windows.clear();
    this.plan = [];
    this.visible = false;
  }

  private onDisplaysChanged(): void {
    this.rebuild();
    if (this.visible && this.state) this.show(this.state);
  }

  private applyVisibility(): void {
    for (const win of this.windows.values()) {
      if (win.isDestroyed()) continue;
      // Click-through when the user asked to keep working underneath.
      win.setFocusable(this.options.blockInput);
      if (this.options.blockInput) {
        win.setIgnoreMouseEvents(false);
        win.showInactive(); // never steal the caret from the app underneath
        win.focus();
      } else {
        win.setIgnoreMouseEvents(true, { forward: true });
        win.showInactive();
      }
    }
  }

  private rebuild(): void {
    this.dispose();

    const displays = screen.getAllDisplays().map((display) => ({
      id: display.id,
      bounds: {
        x: display.bounds.x,
        y: display.bounds.y,
        width: display.bounds.width,
        height: display.bounds.height,
      },
      primary: display.id === screen.getPrimaryDisplay().id,
    }));

    this.plan = planOverlays(displays, {
      requested: this.options.requestedMode,
      coverAllDisplays: this.options.coverAllDisplays,
      platform: process.platform,
      osVersion: process.getSystemVersion(),
    });

    for (const plan of this.plan) {
      this.windows.set(plan.displayId, this.createWindow(plan));
    }
  }

  private createWindow(plan: OverlayPlan): BrowserWindow {
    const frosted = plan.frosted;
    const win = new BrowserWindow({
      x: plan.bounds.x,
      y: plan.bounds.y,
      width: plan.bounds.width,
      height: plan.bounds.height,
      frame: false,
      transparent: frosted,
      backgroundColor: frosted ? "#00000000" : "#05070b",
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      roundedCorners: false,
      focusable: false,
      show: false,
      title: "Watched Shield",
      webPreferences: {
        preload: this.options.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        devTools: false,
        backgroundThrottling: false,
      },
      ...(frosted && process.platform === "darwin"
        ? { vibrancy: "fullscreen-ui" as const, visualEffectState: "active" as const }
        : {}),
      ...(frosted && process.platform === "win32"
        ? { backgroundMaterial: "acrylic" as const }
        : {}),
    });

    win.removeMenu();
    win.setAlwaysOnTop(true, "screen-saver", 1);
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    // Not a promise that the OS keeps everywhere, but where it is honoured this
    // is what makes the shield survive a screen share.
    win.setContentProtection(true);

    // A shield that can be dismissed with F5 is not a shield.
    win.webContents.on("before-input-event", (event, input) => {
      const key = input.key.toLowerCase();
      const combo = (input.control || input.meta) && !input.shift && !input.alt;
      if (
        key === "f12" ||
        key === "f5" ||
        (combo && ["r", "w", "q"].includes(key)) ||
        (input.alt && (input.meta || input.control) && key === "i")
      ) {
        event.preventDefault();
      }
    });

    win.webContents.on("did-finish-load", () => {
      const state = this.overlayState();
      if (state) win.webContents.send(IPC.overlayState, state);
    });

    void win.loadFile(this.options.htmlPath);
    return win;
  }
}
