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

**Live now:** <https://watched-zeta.vercel.app> — landing page at `/`, the guard console at
[`/guard`](https://watched-zeta.vercel.app/guard). Allow the camera on `/guard`; everything else
works without it (the console falls back to simulation and says so).

---

## The surfaces

| Route | What it is |
| --- | --- |
| `/` | **The front door.** The landing page: a Vite-built scroll site served from the same deployment (see [the landing page](#the-landing-page)). |
| `/guard` | **The product.** Synthetic payroll/medical document behind a live face counter. Blur-on-intrusion, incident log, payload inspector, pairing code, policy controls, keyboard demo triggers — and a **close session** that actually closes it. |
| `/room` | Join a room by code (or pick a recent session). |
| `/room/[code]` | **The second screen.** Live face count + sparkline, shield state, incident log, policy controls, remote kill switch, pairing QR, and a literal dump of everything that monitor can see. Optional hand control: swipe to page through it. |
| `/report/[code]` | Post-session report: incidents, shielded time, detection→blur latency, event table, privacy receipt, JSON/CSV export. |
| `/product` | The long-form version of the pitch, if you want the words without the scroll effects. |
| `/api/*` | The fullstack layer (see [API](#api)). |

Demo triggers on `/guard`: keys **0–3** simulate that many faces, **P** overrides the shield
(logged as an incident), and the "Demo script" toggle runs a 1 → 2 → 1 face loop for a stage run.

---

## The landing page

`/` is not a Next route. `landing/` is its own Vite + React app, and
`scripts/build-landing.mjs` builds it into `public/{index.html,assets,hands}`, which
`next.config.ts` rewrites to the root. One deployment, one link:
**`https://watched-zeta.vercel.app`** opens the landing page, and every call to action on it is a
same-origin path (`/guard`, `/room`), so the pitch and the product can never drift onto different
hostnames.

The page itself: a camera object drawn on one canvas (`landing/src/site/scene.ts`, projected from
a 3D mesh, no WebGL), microtext instrument labels scattered over it, a dark/light switch that
sweeps a clip-path out of the button, and a scroll-driven turn from wireframe to solid.

### Hand control (on the landing page, off by default)

The hero can be driven without touching anything — but only after you click the hand button. A
camera on a marketing page is not something to start on its own, and nothing runs until you press.

- **Swipe is the only gesture.** An open hand (two or more straight fingers) crossing 0.15 image
  widths within 550 ms, roughly horizontally, one per 700 ms, moves the page one stop — the same
  stops the scroll has. There is no pinch-zoom: a second gesture on the same hand was a second
  thing to get wrong.
- **It is taught, not assumed.** While hand control is on and no swipe has landed, the HUD card
  carries a coach: a hand that sweeps across a track, a meter that fills with the palm's measured
  travel against the threshold, and a **show me** button that performs one swipe so the effect is
  visible even if the camera never comes up. It leaves after the first real swipe.
- **There are visible controls too.** Previous/next arrow buttons at the bottom right and the
  ← / → keys call the same `move()` the swipe does, so a keyboard user never has to discover a
  camera gesture to get off the first screen.
- **On device, and loud when it fails.** MediaPipe's hands solution runs from files we serve
  ourselves (`public/hands`, vendored by `landing/scripts/vendor-hands.mjs`). Frames go into a
  640×480 canvas and nowhere else; the self-view in the HUD exists so you can see whether the
  model found your hand at all. Every silent hang becomes a sentence: assets are preflighted,
  warm-up is capped at 25 s, each frame has a 6 s timeout, and the readout counts stalled frames.
- **Two ways in for the bundle.** If the `<script src>` for `hands.js` is refused (a MIME
  refusal under `nosniff`, an extension, a proxy), the same file is fetched and run from a blob
  URL, and model URLs carry a `?v=` tag so a cached 404 from an older deployment cannot poison the
  pipeline.

`landing/README.md` has the details, including the wasm-glue trap: without
`hands_solution_wasm_bin.js`, MediaPipe does not throw — `send()` simply never answers, and the
console reads `0 fps` forever.

### Hand control on the rooms

`/room` and `/room/[code]` carry the same control, because a monitor is exactly the screen you
want to drive while standing back from the keyboard: the button sits bottom right, the HUD bottom
left, and it is off until you press it.

- **A swipe pages the dashboard**, by most of a screen and never off either end, in the same
  direction sense as the landing page. A room has no scroll stops for a swipe to land on, so this
  is the honest mapping: `src/lib/pageSwipe.ts` is pure maths about `scrollTop`, and it is tested
  (`npm run test:hand`) rather than eyeballed.
- **The camera pipeline is the app's own copy** of the landing page's —
  `src/hooks/useHandGestures.ts` and `src/lib/gestures.ts` — because the landing page is a
  separate Vite build and the two trees cannot import from each other. A copy that drifts is
  worse than no copy, so `npm run test:hand` feeds identical synthetic hands to both trackers
  and fails if the events, the shape readings, or the thresholds differ by anything at all.
- **`HandControl` defaults its own swipe behaviour.** A server component cannot hand a function
  to a client component, so `onSwipe` is optional and falls back to "page this document" inside
  the component; a client parent can still pass its own handler.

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

### Closing a session

**close session** in the guard console used to flip a label and print a toast, which reads exactly
like a dead button: the camera kept counting and the console kept sitting there. Now it:

1. stops the camera, so a closed session is not still watching the room;
2. sends `DELETE /api/sessions/:code` (`flush` first, so the last events are written), and the
   server stamps `endedAt`;
3. covers the console with a card that says the session is closed and offers the two places left
   to go — **open the report**, or **back to the landing page** — plus **stay here**. Do nothing
   and it returns to the landing page after four seconds.

The close request is time-boxed at two seconds and its result is checked: if the server does not
confirm, the card says *"the server did not confirm the close"* with the reason, instead of
claiming something that did not happen. `npm run smoke` covers the API half — the close is
stamped, the report is still readable afterwards, and a second close is not an error.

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
landing/                     the landing page: its own Vite + React app
  src/site/                  scene.ts, gestures.ts, useHandControl.ts, App.tsx, site.css
  scripts/vendor-hands.mjs   copy every @mediapipe/hands runtime asset into public/hands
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
  build-landing.mjs          build landing/ and copy it into public/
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

Live at **`https://watched-zeta.vercel.app`** — project `watched`
(`prj_EVhQ4CoihXpmC3X3SqAGuTin3Rwu`), built from `arena/f4d301f7-watched`, promoted to production
with the alias assigned. It is public: the landing page at `/`, the guard console at `/guard`.

`/api/health` reports what it is actually talking to, and on production it says:

```json
{"ok":true,"storage":"postgres","ephemeral":false,
 "note":"Telemetry is persisted in Postgres. Frames never leave the browser."}
```

So sessions and the audit trail survive a cold lambda and pairing works across instances. Nothing
about that is hidden in an env var you have to guess at — if `storage` ever reads `"memory"`, the
database string is missing and the doc says so.

---

## Deploy it yourself

1. **Database (recommended).** Create a free Neon Postgres project and copy the pooled
   connection string. Without it the app still deploys, but sessions live inside one lambda
   instance — the monitor/report can 404 when Vercel routes to a different instance.
2. **Import the repo** at [vercel.com/new](https://vercel.com/new). Framework is auto-detected
   as Next.js; leave the build command alone — `npm run build` first builds `landing/` into
   `public/` and then runs `next build`, so the landing page ships with the app. `npm install`
   runs the postinstall steps that vendor MediaPipe's wasm (and the hand model, from `landing/`).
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
npm run test:hand     # 11 tests: gesture parity with the landing page, swipe paging
npm run build         # production build
npm run verify        # all of the above

cd landing && npm run test:orb && npm run test:gesture
                      # 15 checks: the camera object's projection, and the swipe maths

npm run dev &         # then, against the running server:
npm run smoke         # 43 checks: schema rejection, kill switch, close, SSE, exports, every link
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

## Honest limits (say these out loud)

- **In the browser it is one tab.** The deployed page blurs the guarded page only; Slack, your
  IDE, and native apps keep rendering. That is the honest ceiling of a web page, and it is the
  ceiling of this product.
- **There is no desktop app.** `desktop/` holds an unfinished Electron experiment — it is not
  built, signed, or distributed, and nothing on the site claims otherwise.
- **It needs a camera pointed at the room.** No permission, no protection — the console shows
  "no eyes" rather than a false sense of safety.
- **Counting is not identity.** Two faces means two faces. No embeddings, no recognition, no
  authentication factor.
- **A phone camera escapes.** A phone pointed at the display, a mirror behind you, or a capture
  taken after the shield lifts all bypass it. The shield is a speed bump with telemetry, not a
  vault.
- **A second face is not always a threat.** The policy is a knob (`relaxed` / `balanced` /
  `strict`), and the override button exists precisely because you are the one who knows the room.

See [`docs/DEMO.md`](docs/DEMO.md) for a 90-second stage script and the judge Q&A.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Camera permission was declined" | Browser blocked it, or you are inside an iframe. Open the page in its own tab and allow the camera. |
| Console shows `simulated` | Camera is blocked and the guard fell back to simulation (probably an embedded preview). Keys 0–3 still drive the full pipeline. |
| Session 404s on a second device | `/api/health` says `storage: "memory"` — no `DATABASE_URL` in that environment, so sessions live in one server process. Add the Neon string and redeploy; `npm run db:check` proves the database first. |
| Detector stuck on "warming" | `public/mediapipe/` is empty — run `npm run vendor:mediapipe` (also runs on `npm install`). |
| Report says "That report has expired" | Same cause: memory store. `npm run db:check` + add `DATABASE_URL` to Vercel ([§1](docs/FIXES.md)). |
| The URL asks for a Vercel login | Deployment Protection is on *All Deployments* — turn it off in *Project → Settings → Deployment Protection*. |
| Camera blocked in the preview pane | The preview is a sandboxed iframe; open `/guard` in its own tab ([§3](docs/FIXES.md)). |
| `phase: production` 404 on report | Codes are per-store; an in-memory restart wipes them. Postgres fixes it. |

---

Built as a hackathon-scale product with production-shaped edges: no cloud ML, no keys, no
frames on the wire — just a face counter, a blur, and a ledger. One link, one database, one
story.
