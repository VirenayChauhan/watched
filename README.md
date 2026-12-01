# Watched — the screen that guards itself

A privacy screen as software, not plastic. Your webcam counts **faces, never identities**.
The moment a second person leans into your frame, everything sensitive on the tab blurs in
tens of milliseconds, an entry lands in an append-only audit trail, and a second device — your
phone — shows what happened.

> The inversion: *it measures the room, and protects the user.*

- **Detection:** MediaPipe BlazeFace (short-range), self-hosted, WebAssembly, ~8–10 fps on a laptop CPU.
- **Protection:** one `data-shield` attribute on `<html>` → `filter: blur(26px)`. No React in the blur path.
- **Fullstack:** Next.js App Router + Postgres (Neon) — sessions, telemetry ingest, a live SSE channel, a remote kill switch, exports, and shareable reports.
- **Privacy:** frames never leave the browser. The server stores counts, transitions, and a stopwatch reading. Nothing else — the write schema rejects anything else.

---

## The surfaces

| Route | What it is |
| --- | --- |
| `/` | The pitch: mechanism, the exact telemetry schema, honest limits, recent sessions. |
| `/guard` | **The product.** Synthetic payroll/medical document behind a live face counter. Blur-on-intrusion, incident log, payload inspector, pairing code, policy controls, keyboard demo triggers. |
| `/room` | Join a room by code (or pick a recent session). |
| `/room/[code]` | **The second screen.** Live face count + sparkline, shield state, incident log, policy controls, remote kill switch, pairing QR, and a literal dump of everything that monitor can see. |
| `/report/[code]` | Post-session report: incidents, shielded time, detection→blur latency, event table, privacy receipt, JSON/CSV export. |
| `/api/*` | The fullstack layer (see [API](#api)). |
| `desktop/` | **The native shell.** Electron app that covers every app on the display and blocks OS screen capture — same detector, same policy, same audit trail. |

Demo triggers on `/guard`: keys **0–3** simulate that many faces, **P** overrides the shield
(logged as an incident), and the "Demo script" toggle runs a 1 → 2 → 1 face loop for a stage run.

---

## How it works

```
                    ┌──────────────────────── browser (guard tab) ────────────────────────┐
  camera ─────────▶ │  <video> ─▶ 320×240 canvas ─▶ MediaPipe BlazeFace (wasm)             │
                    │                                   │                                  │
                    │                                   ▼  face count (int)               │
                    │                        shield machine (pure fn, 110ms tick)          │
                    │                                   │                                  │
                    │        ┌──────────────────────────┴───────────────────────┐          │
                    │        ▼                                                  ▼          │
                    │  <html data-shield="on">                          telemetry queue      │
                    │  filter: blur(26px)  ← the actual protection       (batch + dedupe)   │
                    └──────────────────────────────────────────────────────────┼──────────┘
                                                                               │ counts only
                                                                    ┌──────────▼──────────┐
                                                                    │  Next route handlers │
                                                                    │  zod .strict()       │
                                                                    └──────────┬──────────┘
                                                                               │
                                                              ┌────────────────▼─────────────┐
                                                              │ Postgres (Neon) or in-memory │
                                                              │ sessions + events (append)   │
                                                              └────────────────┬─────────────┘
                                                                               │ SSE / polling
                                                                    ┌──────────▼──────────┐
                                                                    │  phone monitor tab  │
                                                                    └─────────────────────┘
```

Three deliberate decisions:

1. **The blur is CSS, driven imperatively.** A `setState`→paint round trip costs a frame;
   writing the attribute in the detection loop does not. The console reports the measured
   `detect → blur` time from `performance.now()`, not a marketing number.
2. **The shield has hysteresis.** Engage on the first frame over the threshold, release only
   after the room has been calm for `holdMs`. Otherwise a head turning would strobe the screen.
3. **The server is a witness, not a camera.** It can prove *that* two faces appeared at 14:03
   and that the blur landed 94 ms later. It cannot know who they were or what was on screen.

### The privacy contract, enforced by types

`src/lib/types.ts` has no field that can hold pixels, crops, or identities — and request
bodies are `.strict()` so unknown keys are a **422**, not a silent write:

```bash
curl -X POST /api/sessions/ABC123/events -d '{"events":[{"kind":"faces_seen","faceCount":1,
  "shield":"clear","message":"x","image":"data:image/jpeg;base64,…"}]}'
# 422 {"error":"Payload rejected by the telemetry schema",
#      "issues":[{"path":"events.0","message":"Unrecognized key(s) in object: 'image'"}]}
```

That rejection is covered by `npm run smoke`, so the demo's strongest claim is also a test.

### Opening your own document

The two synthetic documents are a demo, not a product. Click **open document** in the guarded
window — or drag a file onto it — and the shield protects *that*:

- **PDF** and **image** files are rendered from a `blob:` URL, **text/CSV/JSON/Markdown** is read
  and shown as text. All of it inside `.guard-surface`, so a second face blurs a real file exactly
  as it blurs the fake one.
- Nothing is uploaded. There is no upload route to call: the file never leaves the tab, and the
  only trace on the server is one event, `document_opened`, carrying a *kind* and a *byte count*.
  The filename is deliberately not in it — `layoffs-2027.xlsx` is the secret.
- `.docx` / `.xlsx` / `.pptx` are refused with a reason rather than silently converted, because
  rendering them in a tab means uploading them somewhere.
- Text is clamped at 200,000 characters and files over 40 MB are refused, so a giant log cannot
  wedge the guard's reaction time.

`npm run test:doc` covers the routing and the wire format (14 checks), including "the timeline
message names no file".

---

## Quick start

```bash
npm install          # also vendors MediaPipe's wasm + model into public/mediapipe
npm run dev          # http://localhost:3000
```

No keys, no accounts, no cloud calls. The detector assets are copied from
`node_modules/@mediapipe/face_detection` by `scripts/vendor-mediapipe.mjs`, so the demo works
on a conference Wi-Fi network with the CDN blocked.

Useful routes to start with: `/guard` (allow the camera), then copy the pairing link into a
second window, or scan the QR on your phone.

Optional — persist sessions in Postgres instead of process memory:

```bash
cp .env.example .env.local
# DATABASE_URL=postgres://user:pass@host/db?sslmode=require
```

The schema is created automatically on first write; `db/schema.sql` is there if you prefer to
run it yourself.

---

## Stack

- **Next.js 15** (App Router, route handlers, streaming SSE) + React 19 + TypeScript.
- **MediaPipe BlazeFace** for face counting, self-hosted wasm (no CDN, no keys, no uploads).
- **Postgres** via `@neondatabase/serverless` in production; an in-process store for local dev and previews. One interface, two adapters (`src/lib/store/`).
- **zod** for the telemetry contract, hand-written CSS for the console (no UI framework, no runtime styling deps).
- Fonts self-hosted through `geist`.

```
public/                      generated at deploy time by scripts/build-landing.mjs
  index.html                 the Vite landing page, served at / by a rewrite
  assets/  hands/            its bundle and the vendored hand model
src/
  app/
    product/page.tsx         the long-form product page (was at /)
    guard/page.tsx           ★ the guarded console
    room/page.tsx            join by code
    room/[code]/page.tsx     second-screen monitor (SSR + SSE)
    report/[code]/page.tsx   shareable post-session report
    api/sessions/…           create · snapshot · events · stream · export
    api/documents/route.ts    synthetic payroll / medical docs (server-generated)
    api/health/route.ts       which store am I talking to?
  components/                GuardConsole, RoomMonitor, Timeline, DocumentView, HeroDemo…
  hooks/
    useFaceDetector.ts       camera + BlazeFace loop + simulation override
    useGuardSession.ts       session lifecycle, telemetry queue, SSE, payload inspector
  lib/
    shieldMachine.ts         ★ pure engage/release logic (the whole policy)
    types.ts                 domain model + privacy-proof types
    validation.ts            strict wire schema
    stats.ts                 every number in the report, derived from events
    store/{memory,postgres,index}.ts
    documents.ts             synthetic sensitive documents + canary tokens
scripts/
  vendor-mediapipe.mjs       copy wasm/model into public/
  smoke.mjs                  27-check fullstack smoke test
```

---

## API

| Method & path | Purpose |
| --- | --- |
| `POST /api/sessions` | Arm a session. Body: `{label?, source?, settings?}` → snapshot + pairing code. |
| `GET /api/sessions?limit=10` | Recent sessions, newest first. |
| `GET /api/sessions/:code?since=<eventId>` | Snapshot (session + events + stats); `since` makes it an incremental poll. |
| `POST /api/sessions/:code/events` | Telemetry ingest, max 25 events per batch, `.strict()` validated. |
| `PATCH /api/sessions/:code` | `{sensitivity?, holdMs?, panic?, shield?}` — policy changes and the remote kill switch; each mutation writes an event. |
| `DELETE /api/sessions/:code` | Close the session (audit trail stays). |
| `GET /api/sessions/:code/stream` | SSE: `{session, events[]}` on every revision, keep-alives, 1 s tail, auto-reconnect. |
| `GET /api/sessions/:code/export?format=json\|csv` | Download the audit trail (`watched.session.v1`). |
| `GET /api/documents?kind=payroll\|medical&seed=…` | Server-generated demo document with a canary token. |
| `GET /api/health` | Storage backend, detector location, ephemeral flag. |

Why SSE instead of websockets: the stream tails the database (not an in-memory bus), so two
tabs landing on two different serverless instances still see the same state.

---

## Live deployment

The project is deployed on Vercel as **`watched`** (project `prj_EVhQ4CoihXpmC3X3SqAGuTin3Rwu`), building from
this branch: production URL `https://watched-zeta.vercel.app` (deployment `dpl_EFshYKjXxae2Jsw6uSaZCGPw3hc2`,
promoted, alias assigned).

Two things to know about that deployment — both have a five-minute fix, spelled out in
[`docs/FIXES.md`](docs/FIXES.md):

1. **Deployment protection is on** for the team (`All Deployments` → Vercel Authentication), so the URL asks
   for a Vercel login. For a public demo link, turn it off in *Project → Settings → Deployment Protection*.
2. **No `DATABASE_URL` is set yet**, so `/api/health` reports `storage: "memory"` and sessions live inside a
   single lambda instance. The landing page, guard console, blur, and telemetry all work; pairing the monitor
   on a *different* instance may 404. Add the Neon string (below) and redeploy to make the trail durable.

### Deploy it yourself

## Deploy to Vercel

1. **Database (recommended).** Create a free Neon Postgres project and copy the pooled
   connection string. Without it the app still deploys, but sessions live inside one lambda
   instance — the monitor/report can 404 when Vercel routes to a different instance.
2. **Import the repo** at [vercel.com/new](https://vercel.com/new) (framework auto-detected:
   Next.js; build `next build`; install `npm install` — the postinstall step vendors MediaPipe).
3. **Environment variable:** `DATABASE_URL` = your Neon string (all environments).
4. Deploy. Check `/api/health` — `storage: "postgres"`, `ephemeral: false`.

CLI equivalent:

```bash
npx vercel link
npx vercel env add DATABASE_URL production
npx vercel --prod
```

Notes for the deployed demo: camera access needs HTTPS (Vercel gives you that) and it needs a
real tab — **embedded iframes can block the camera**, in which case the console says so and
switches to simulation mode instead of pretending to protect you.

---

## Verify it

```bash
npm run typecheck     # strict TS across app, hooks, stores
npm run test:shield   # 8 tests for the engage/release machine (pure function)
npm run test:ui       # 13 tests for the buttons' fallbacks (popups, clipboard, downloads)
npm run test:store    # 12 tests for the Postgres adapter, against real Postgres (PGlite)
npm run test:doc      # 14 tests for opening a local document: routing + what leaves the tab
npm run build         # production build
npm run verify        # all of the above

npm run dev &         # then, against the running server:
npm run smoke         # 38 checks: schema rejection, kill switch, SSE, exports, every link
```

`npm run test:store` runs the real Postgres adapter — real `db/schema.sql`, real SQL, real
pg-types parsing — against PGlite behind a Neon-shaped fetch shim, including the case that
matters: a *second process* reading the session the first one wrote. That is what makes the
durable store trustworthy without a database or credentials.

`npm run smoke` is the honest check: it asserts the frame-smuggling payload is rejected, that
the kill switch shields the device and lands in the event log, that SSE delivers state, that the
report states zero frames uploaded, and that **every link and export the interface renders
resolves with the right status and a named filename**.

`npm run test:ui` exists because "the buttons don't work" is usually the browser, not the app:
a preview iframe drops `window.open`, `navigator.clipboard` and `<a download>` without an error.
`src/lib/browser.ts` wraps all three with fallbacks, and this test drives them with a fake DOM —
popup blocked → navigate in place; clipboard denied → hidden-textarea copy → otherwise show the
code; download refused → open the export URL.

---

## Desktop app — the shield that actually covers your screen

The browser build protects one tab; that is the honest ceiling of a web page. The native shell
in [`desktop/`](desktop/README.md) removes it: a frameless window at screen-saver level covers
every app on the display, clicks and keys land on the curtain instead of Slack, and
`setContentProtection` keeps the shield out of screen recordings and screenshots on macOS and
Windows.

```bash
cd desktop
npm install
npm run prepare:server   # bundle the Next server into the app (~90 MB, offline)
npm start                # or: WATCHED_URL=http://localhost:3000 npm run dev
npm run dist:mac         # .dmg — also dist:win, dist:linux (build on the target OS)
```

The shell is a shell, not a fork: `desktop/src/main.ts` boots the bundled Next server on a
loopback port and loads the real `/guard` page, and the console still owns the policy and the
telemetry. The only thing that crosses the bridge is one boolean — *is the curtain up* — which
also drives the `data-shield` attribute in the browser build, so the two can never disagree.

| | Browser | Desktop |
| --- | --- | --- |
| Curtain covers | this tab | every app on the display (multi-monitor aware) |
| Screenshots / recording | captured | excluded by the OS while shielded (macOS, Windows 11/10) |
| Input while shielded | free | blocked, with a **logged** lift |
| Kill switch | phone monitor | phone monitor + `⌘⇧H` from anywhere |
| Offline | needs a server | bundled server, no network, no telemetry |

Platform reality (and the code enforces it): macOS → frosted glass + capture protection;
Windows 11 ≥ 22H2 → acrylic + capture protection; Windows 10 → opaque curtain + capture
protection; Linux → opaque curtain, **no** capture exclusion. A transparent shield on a
compositor that cannot blur would be worse than none, so `resolveShieldMode()` downgrades it.
A 5-minute watchdog force-lifts a shield whose camera went silent — nobody gets locked out of
their own machine. See [`desktop/README.md`](desktop/README.md) for the full matrix, signing,
and troubleshooting.

---

## Honest limits (say these out loud)

- **In the browser it is one tab.** The deployed page blurs the guarded page only; Slack, your
  IDE, and native apps keep rendering. The [desktop shell](desktop/README.md) covers the whole
  display, but only that display — a second monitor it is not running on stays visible.
- **It needs a camera pointed at the room.** No permission, no protection — the console shows
  "no eyes" rather than a false sense of safety.
- **Counting is not identity.** Two faces means two faces. No embeddings, no recognition, no
  authentication factor.
- **A phone camera escapes.** The desktop build asks the OS to exclude its curtain from screen
  capture (macOS/Windows), but a phone pointed at the display, a mirror behind you, or a
  capture taken after the shield lifts still bypasses it. The shield is a speed bump with
  telemetry, not a vault.
- **A second face is not always a threat.** The policy is a knob (`relaxed` / `balanced` /
  `strict`), and the override button exists precisely because you are the one who knows the room.

See [`docs/DEMO.md`](docs/DEMO.md) for a 90-second stage script and the judge Q&A.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Camera permission was declined" | Browser blocked it, or you are inside an iframe. Open the page in its own tab and allow the camera. |
| Console shows `simulated` | Camera is blocked and the guard fell back to simulation (probably an embedded preview). Keys 0–3 still drive the full pipeline. |
| Session 404s on a second device | No `DATABASE_URL`: sessions live in one server process. Fix in [`docs/FIXES.md` §1](docs/FIXES.md) — then `npm run db:check` proves the database before you redeploy. |
| Detector stuck on "warming" | `public/mediapipe/` is empty — run `npm run vendor:mediapipe` (also runs on `npm install`). |
| Desktop app: "could not start its local server" | Run `npm run prepare:server` in `desktop/` (it builds the standalone Next server the shell boots). |
| Report says "That report has expired" | Same cause: memory store. `npm run db:check` + add `DATABASE_URL` to Vercel ([§1](docs/FIXES.md)). |
| The URL asks for a Vercel login | Deployment Protection is on *All Deployments* ([§2](docs/FIXES.md)). |
| Camera blocked in the preview pane | The preview is a sandboxed iframe; open `/guard` in its own tab ([§3](docs/FIXES.md)). |
| `phase: production` 404 on report | Codes are per-store; an in-memory restart wipes them. Postgres fixes it. |

---

Built as a hackathon-scale product with production-shaped edges: no cloud ML, no keys, no
frames on the wire — just a face counter, a blur, and a ledger.
