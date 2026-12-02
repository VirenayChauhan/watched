# Fixing the four things that are still broken

Everything else in this repo works. These are the remaining gaps, why they exist, and the
exact fix for each — in the order they bite a live demo.

| # | Symptom | Cause | Time |
| --- | --- | --- | --- |
| 1 | A report link says **"That report has expired"**, or a monitor on a second device 404s | no `DATABASE_URL`: sessions live in one lambda's memory | 5 min |
| 2 | The URL asks for a **Vercel login** before showing anything | Deployment Protection is set to *All Deployments* | 1 min |
| 3 | The page says **"Camera is blocked inside this preview frame"** and falls back to simulation | the preview pane is a sandboxed iframe, and browsers refuse camera + popups there | 10 sec |
| 4 | `npm run dist:mac` fails, or the built app is "damaged" | installers have to be built on the target OS, and unsigned builds are quarantined | 10 min |

---

## 1. Make reports survive more than one lambda

**Why it happens.** Look at `/api/health`:

```json
{ "ok": true, "storage": "memory", "ephemeral": true }
```

`storage: "memory"` means the audit trail lives in the Node process that created it. Vercel
runs several instances of the same function; the guard hits one, the report hits another, and
the second one has never heard of that code. It looks like a broken button. It is a missing
database.

**The fix** — one Postgres, one environment variable. Neon's free tier is plenty.

**What the value looks like.** It is a connection string, not a token — yours, from your own
database:

```
postgresql://neondb_owner:npg_XXXXXXXXXXXX@ep-cool-name-123456-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require
└─ scheme ─┘ └── user ──┘└─── password ───┘└──────────── pooler host ─────────────┘└db─┘└── keep this ──┘
```

It has to be a **Neon** host: the store uses `@neondatabase/serverless`, which speaks Neon's
HTTP API at `https://<host>/sql` rather than opening a TCP socket. Supabase, RDS, or a local
`postgres` container will not answer that endpoint — `npm run db:check` says so explicitly
instead of failing with a fetch error. (Supporting plain Postgres means adding a TCP client to
the store; ask if you need it.)

1. Create a project at <https://console.neon.tech>. Copy the **pooled** connection string
   (*Connect* → *Pooled connection*); the host contains `-pooler`.
2. Prove it works before you deploy anything:

   ```bash
   DATABASE_URL="postgresql://…-pooler.…neon.tech/watched?sslmode=require" npm run db:check
   ```

   That applies `db/schema.sql`, writes and reads back one incident, verifies no column can
   hold a pixel, deletes its own row, and exits non-zero if anything is off:

   ```
   ✓ connection works — 42ms      ✓ schema applied (4 statements, idempotent)
   ✓ both tables exist            ✓ no column can hold a pixel
   ✓ can write a session          ✓ can write and read an incident (jsonb + timestamptz)
   ✓ left no rows behind                    this database is ready
   ```

3. Give the same value to Vercel: **Project → Settings → Environment Variables →
   `DATABASE_URL`** (Production, and Preview if you use it), then redeploy. From the CLI:
   `vercel env add DATABASE_URL production`.
4. Confirm: `/api/health` now returns `"storage": "postgres"`, `"ephemeral": false`, and a
   report link opens from a different device, a different browser, or after a cold start.

**For local development** put the same line in `.env.local` (Next loads it automatically;
`npm run db:check` reads it too). Without it, local dev keeps using the in-memory store — which
is fine, because a single `next dev` process is exactly one instance.

**If you would rather not run Postgres**, the honest alternative is to keep the guard and the
report in the same tab/process: open the report from the console that created the session,
and don't expect a phone on a different lambda to find it. The report page now says this out
loud and lists the sessions the instance does remember.

---

## 2. Let other people open the URL

**Why it happens.** The team has *Deployment Protection → All Deployments → Vercel
Authentication* on, so every request needs a Vercel login. Judges and teammates see a login
wall, not the pitch.

**The fix.** Project → **Settings → Deployment Protection** → *Vercel Authentication* →
**Only Preview Deployments** (keeps preview URLs private, makes production public) → Save.

Verify in a private window (no Vercel session): the landing page should load, and
`curl -sI https://watched-zeta.vercel.app | head -1` should return `HTTP/2 200` rather than a
302 to `vercel.com/sso`.

If you want production to stay private for a while, use *Protection Bypass for Automation*
and share the bypass token instead — do **not** put the token in the deck.

---

## 3. Get a real camera in the preview

**Why it happens.** The preview pane is an iframe with a sandbox that does not grant
`camera`, and it blocks popups. The console notices (`detector.inIframe`) and drops into
simulation so the demo still runs — keys **0–3** drive the whole pipeline exactly as a real
face would.

**The fix.** Open `/guard` **in its own tab** (the ↗ icon on the preview, or
`http://localhost:3000/guard`) and allow the camera. Then the counter is real.

Same root cause, same fix, for the two buttons that used to do nothing: `Report` and
`Live monitor` call `window.open`, which a sandboxed iframe refuses. Since v`f581b55` they
fall back to navigating in place and say so, and `monitor link` falls back from the clipboard
to a hidden textarea and then to showing you the code. Nothing dead-ends either way.

The desktop app has neither limitation: it is not an iframe, and it owns its own camera
permission prompt.

---

## 4. Build the desktop installers

**Why it happens.** `electron-builder` cannot cross-build a macOS DMG from Linux, and it needs
the Electron binary for the target platform. In a sandbox with no display and restricted
egress, it fails at `unable to verify the first certificate` while downloading that binary —
that is the environment, not the config.

**The fix.** Build on the machine you want to run it on:

```bash
cd desktop
npm install
npm run prepare:server      # bundles the Next app into app-server/ (~90 MB)
npm run dist:mac            # .dmg + .zip   (arm64 + x64)
npm run dist:win            # NSIS .exe     (x64 + arm64)
npm run dist:linux          # AppImage + .deb
```

The artifacts land in `desktop/release/`. For a hackathon demo, an unsigned build is enough:

- **macOS** — Gatekeeper says "damaged" or "unidentified developer":
  `xattr -dr com.apple.quarantine "/Applications/Watched.app"`
- **Windows** — SmartScreen: *More info* → *Run anyway*.
- **Linux** — `chmod +x Watched-*.AppImage && ./Watched-*.AppImage`.

For real distribution, sign: `CSC_LINK`/`CSC_KEY_PASSWORD` (macOS + Windows) and
`APPLE_ID`/`APPLE_APP_SPECIFIC_PASSWORD`/`APPLE_TEAM_ID` for notarization.
`desktop/assets/entitlements.mac.plist` already carries the camera entitlement and the JIT
flags Electron needs.

If `prepare:server` cannot find a server at launch, the app shows a clear error instead of a
blank window — that means `app-server/` is missing, so rerun `npm run prepare:server`.

---

## Checking it all without clicking anything

```bash
npm run typecheck       # strict TS across app, hooks, stores
npm run test:shield     # 8   engage/release machine
npm run test:ui         # 13  popup / clipboard / download fallbacks
npm run test:store      # 12  the Postgres adapter, against real Postgres (PGlite)
npm run build
npm run smoke           # 38  API, SSE, exports, every rendered link — needs a running server
```

`npm run test:store` is the one that makes fix #1 trustworthy: Neon is Postgres over HTTP, so
the suite runs the **real adapter** — the real `db/schema.sql`, real SQL, real pg-types
parsing — against PGlite behind a Neon-shaped fetch shim. It includes the case that motivated
this page: *a second process reads the session the first one wrote.*
