# Watched — desktop shell

The web app blurs **one tab**. This directory turns the same thing into a native app that
blurs **every app on the display** — Slack, your editor, a fullscreen video — and asks the
OS to keep that curtain out of screen recordings and screenshots.

It is a shell, not a fork. Detection, policy, incident logging, and the audit trail are still
the Next app in `../src`. The Electron layer only owns *coverage*.

```
┌──────────────────────────────────────────────────────────────┐
│ main process (desktop/src/main.ts)                           │
│  ├─ boots the bundled Next server on 127.0.0.1:<random>      │
│  ├─ BrowserWindow → that server's /guard  (the real product) │
│  ├─ shield overlay window per display, pre-warmed, hidden    │
│  └─ tray + global shortcuts + watchdog                       │
└───────────────▲──────────────────────────────────────────────┘
                │ contextBridge (desktop/src/preload.ts)
┌───────────────┴──────────────────────────────────────────────┐
│ the web app, unchanged                                       │
│  guard console ── arms/lifts the native curtain ──► IPC      │
│  overlay window ── "Lift now", logged ────────────► IPC      │
└──────────────────────────────────────────────────────────────┘
```

The console sets one boolean for the DOM attribute and the native curtain:

```ts
const covered = shield === "shielded" && !peeking; // the same value drives data-shield
covered ? desktop.armShield(payload) : desktop.liftShield();
```

That is why the browser build and the desktop build can never disagree about whether the
screen is protected, and why the audit trail keeps its single source of truth.

## What the shell adds

| Capability | Browser build | Desktop build |
| --- | --- | --- |
| Curtain covers | the guarded tab | every app on every display (or one, if you prefer) |
| Screen recording / screenshots | capture whatever is on screen | excluded by the OS while the shield is up (macOS, Windows) |
| Input while shielded | you can click anything | clicks and keys go to the curtain; the only way through is a **logged** lift |
| Kill switch | the phone monitor | phone monitor **and** `⌘⇧H` / `Ctrl+Shift+H` from anywhere |
| Network | needs a server | bundled: runs offline, one process, no telemetry |
| Audit trail | server-side | same, posted to the bundled server (or your `DATABASE_URL`) |

## Run it

```bash
cd desktop
npm install
npm run prepare:server     # builds the Next app in standalone mode → desktop/app-server (~90 MB)
npm start                  # builds the shell and launches it
```

Against a live dev server instead of the bundle:

```bash
# terminal 1, repo root
npm run dev
# terminal 2
cd desktop && WATCHED_URL=http://localhost:3000 npm run dev
```

`WATCHED_URL` also accepts a deployment (`https://watched-zeta.vercel.app`), which is handy
for demoing the shell while iterating on the web app — the shell behaves identically, it just
is not offline any more.

## Build an installer

```bash
npm run dist:mac     # .dmg + .zip  (arm64 + x64)
npm run dist:win     # NSIS .exe    (x64 + arm64)
npm run dist:linux   # .AppImage + .deb
```

These must run **on the target OS** (electron-builder cannot cross-build a mac DMG from Linux
without extra tooling). Output lands in `desktop/release/`.

Unsigned builds will be blocked by Gatekeeper / SmartScreen until you sign them. For a
hackathon demo, `xattr -dr com.apple.quarantine "/Applications/Watched.app"` on macOS or
"More info → Run anyway" on Windows is enough. For real distribution set `CSC_LINK` /
`CSC_KEY_PASSWORD` (macOS, Windows) plus `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` /
`APPLE_TEAM_ID` for notarization; `desktop/assets/entitlements.mac.plist` already carries the
camera entitlement and the JIT flags Electron needs.

## Platform matrix — what is actually true per OS

| OS | Shield style | Screen-capture exclusion | Notes |
| --- | --- | --- | --- |
| macOS 12+ | frosted glass (`vibrancy: fullscreen-ui`) | yes (`setContentProtection`) | camera prompt via `NSCameraUsageDescription` |
| Windows 11 22H2+ (build ≥ 22621) | acrylic blur | yes (`WDA_EXCLUDEFROMCAPTURE`) | |
| Windows 10 | opaque curtain | yes | acrylic is unavailable, so the shell refuses to fake it |
| Linux (X11 / Wayland) | opaque curtain | **no** | no portable blur-behind, no capture exclusion — the app says so in the tray |

`resolveShieldMode()` in `src/overlayPlan.ts` makes those decisions, and it refuses to build a
transparent window on a compositor that cannot blur: a see-through shield would be worse than
no shield. `npm test` covers exactly that case.

## Controls

| Action | How |
| --- | --- |
| Shield everything now | `⌘⇧H` / `Ctrl+Shift+H`, tray → *Shield everything now*, or the **shield now** button in the console |
| Lift the shield | the curtain's **Lift now — logged** button, tray → *Lift shield*, or `⌘⇧L` — every lift writes a `manual_peek` incident and re-arms after 5s |
| Policy | tray → sensitivity, or the normal policy card (server-side, follows the room) |
| Coverage | tray → *Cover every display*, *Block input while shielded*, *Block screen capture* |
| Diagnostics | tray → *Open guard window*, *Report for `<code>`* |

**Nobody gets locked out.** A shield that is still up after 5 minutes with no fresh face data
is force-lifted by a watchdog and announced with a notification — a dead camera must not brick
your desktop. The tray and the console stay reachable while the curtain is up.

## Privacy

Nothing changes about the promise: frames never leave the device, and the shell does not add a
network path. The bundled server runs on loopback, has no telemetry (`NEXT_TELEMETRY_DISABLED`),
and only receives the same counts the web app already sent. Without `DATABASE_URL` the session
store is in-memory — fine here, because the desktop app is a single server process.

## Verify without a display

There is no GPU/display in CI (or in the sandbox this was written in), so the shell is verified
by what it can prove headlessly:

```bash
npm run typecheck     # tsc over main/preload/overlay-preview code
npm test              # 25 checks: overlay plan, OS blur/capture support, watchdog, config coercion
npm run build         # emit dist/ + copy the overlay renderer
```

`test/overlay-plan.test.mjs` covers the parts that would otherwise be "trust me": multi-display
coverage, hot-plug re-planning, Windows build detection, the Linux frost downgrade, and the
settings-file hardening. The renderer path itself is verified by serving the bundled server and
checking `/guard`, `/mediapipe/*` and `/api/health` respond — see the root README's *Verify it*.

## Assets

`assets/icon.png` (1024², app icon), `assets/tray.png` (colour, Windows/Linux),
`assets/trayTemplate.png` (+`@2x`, macOS template image). Regenerate with ImageMagick:

```bash
cd desktop
convert -size 1024x1024 gradient:'#122036-#05070b' ...
```

(they are committed, so this is only needed if you want a different mark).

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Watched could not start its local server" | `npm run prepare:server` was never run, or `app-server/` was deleted. |
| Blank window with `WATCHED_URL` set | the dev server is not up, or `/api/health` fails — start `npm run dev` in the repo root. |
| Camera never starts | macOS: *System Settings → Privacy & Security → Camera*. Windows: *Settings → Privacy → Camera*. Linux: user must be in the `video` group. |
| Curtain not on top of a fullscreen app | some Linux WMs ignore `screen-saver` level; switch the app to windowed. |
| Curtain stays after a crash | it cannot: overlay windows belong to the app process and die with it. |
| Screen still recorded | Linux has no capture exclusion; on macOS/Windows check that *Block screen capture* is on in the tray. |
