import Link from "next/link";
import { HeroDemo } from "@/components/HeroDemo";
import { SiteHeader } from "@/components/SiteHeader";
import {
  ArrowRight,
  Check,
  Download,
  Fingerprint,
  Lock,
  Server,
  ShieldCheck,
  Terminal,
} from "@/components/icons";
import { getStore, storageBackend } from "@/lib/store";
import { formatClock, formatDuration } from "@/lib/stats";

export const dynamic = "force-dynamic";

const STEPS = [
  {
    n: "01",
    title: "Count, never identify",
    body:
      "BlazeFace runs inside this tab as WebAssembly. Each frame becomes one integer — how many faces are in the room — and the pixels are discarded in the same tick. No crop, no embedding, no name.",
    icon: <Fingerprint />,
  },
  {
    n: "02",
    title: "Blur is one CSS attribute",
    body:
      "The shield is not a React re-render: a data attribute on <html> flips filter: blur(26px) on the guarded surface. That is why the blur lands in tens of milliseconds instead of a frame budget.",
    icon: <Lock />,
  },
  {
    n: "03",
    title: "The server is a witness",
    body:
      "Only counts and transitions are POSTed. The append-only trail lets you prove what happened, export it as CSV, and share a report — without ever shipping a single image off the device.",
    icon: <Server />,
  },
];

const NEVER = [
  "Frames, crops, or video of any kind",
  "Face embeddings or biometric templates",
  "Names, IDs, or who the other person is",
  "Screen contents, keystrokes, or clipboard",
];

const SENT = [
  "How many faces were counted",
  "When the shield engaged and released",
  "Measured detection → blur latency",
  "Your sensitivity policy and session label",
];

export default async function HomePage() {
  const store = getStore();
  const recent = await store.listSessions(5);
  const backend = storageBackend();

  return (
    <main>
      <SiteHeader
        right={
          <>
            <Link href="/room" className="btn btn-ghost btn-sm">
              Join a room
            </Link>
            <Link href="/guard" className="btn btn-primary btn-sm">
              Arm the guard
              <ArrowRight style={{ width: 15, height: 15 }} />
            </Link>
          </>
        }
      />

      <div className="container">
        <section className="hero">
          <div>
            <span className="pill pill-blue">
              <span className="dot live" />
              privacy screen, as software
            </span>
            <h1>
              The screen that
              <br />
              <em>guards itself.</em>
            </h1>
            <p className="lead">
              Your webcam counts faces — never identities. The moment a second person leans
              into your frame, everything sensitive on this tab blurs, an entry lands in the
              audit log, and a live monitor shows exactly what happened. In the desktop build the
              curtain covers every app on the display instead of just this tab. No cloud calls.
              No keys. The pixels never leave the device.
            </p>
            <div className="cta-row">
              <Link href="/guard" className="btn btn-primary btn-lg">
                Open a protected document
                <ArrowRight style={{ width: 16, height: 16 }} />
              </Link>
              <Link href="#how" className="btn btn-lg btn-ghost">
                How the shield works
              </Link>
            </div>
            <div className="hero-facts">
              <span>
                <Check style={{ width: 12, height: 12, verticalAlign: -1 }} /> MediaPipe
                BlazeFace
              </span>
              <span>
                <Check style={{ width: 12, height: 12, verticalAlign: -1 }} /> 0 frames uploaded
              </span>
              <span>
                <Check style={{ width: 12, height: 12, verticalAlign: -1 }} /> ~100ms shield
              </span>
            </div>
          </div>
          <HeroDemo />
        </section>

        <section className="section" id="how">
          <div className="section-head">
            <span className="eyebrow">the mechanism</span>
            <h2>Three moves: count, blur, log.</h2>
            <p>
              Most &ldquo;privacy&rdquo; products ask you to trust a policy. This one asks you
              to read the network panel. The architecture is deliberately boring: a face
              counter, one CSS attribute, and an append-only log.
            </p>
          </div>
          <div className="grid-3">
            {STEPS.map((step) => (
              <article key={step.n} className="panel step">
                <div className="panel-body">
                  <div className="spread">
                    <span className="step-num">{step.n}</span>
                    <span style={{ color: "var(--mint)" }}>{step.icon}</span>
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="section">
          <div className="section-head">
            <span className="eyebrow">what the server sees</span>
            <h2>Every byte that leaves this laptop.</h2>
            <p>
              This is the complete telemetry schema. It is validated with{" "}
              <span className="mono">.strict()</span>, so a client that tries to send a frame,
              a crop, or a face box gets a 422 instead of a silent write.
            </p>
          </div>

          <div className="grid-2">
            <div className="panel">
              <div className="panel-head">
                <span className="panel-title">
                  <Terminal style={{ width: 14, height: 14 }} />
                  POST /api/sessions/:code/events
                </span>
                <span className="pill">application/json</span>
              </div>
              <div className="panel-body">
                <pre className="codeblock">{`{
  "events": [
    {
      "kind": "shield_engaged",
      "faceCount": 2,
      "shield": "shielded",
      "message": "2 faces in frame — shield engaged",
      "detail": {
        "responseMs": 96,
        "triggerAt": 2,
        "policy": "balanced"
      }
    }
  ]
}`}</pre>
                <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
                  That is the entire payload. Counts, a policy name, and a stopwatch reading.
                </p>
              </div>
            </div>

            <div className="stack">
              <div className="panel">
                <div className="panel-body">
                  <div className="spread" style={{ marginBottom: 12 }}>
                    <span className="panel-title" style={{ color: "var(--mint)" }}>
                      <Lock style={{ width: 13, height: 13 }} /> stays in the browser
                    </span>
                  </div>
                  <ul className="trust-list" data-tone="always">
                    {NEVER.map((item) => (
                      <li key={item}>
                        <Check />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="panel">
                <div className="panel-body">
                  <div className="spread" style={{ marginBottom: 12 }}>
                    <span className="panel-title" style={{ color: "var(--blue)" }}>
                      <Server style={{ width: 13, height: 13 }} /> sent to postgres
                    </span>
                  </div>
                  <ul className="trust-list" data-tone="never">
                    {SENT.map((item) => (
                      <li key={item}>
                        <Check />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="section-head">
            <span className="eyebrow">honest limits</span>
            <h2>What this does not do.</h2>
            <p>
              A security tool that oversells itself is a liability. Here is the exact blast
              radius of the shield, in the words we would use on stage.
            </p>
          </div>
          <div className="limits">
            <div className="limit">
              <h4>In the browser it covers this tab only</h4>
              <p>
                The shield in this page lives in the page: Slack, your editor, and a native
                payroll client keep rendering. The desktop build (the Electron shell in{" "}
                <b className="mono">desktop/</b>) puts a native window at screen-saver level over
                every app on the display. Same detector, same policy, same audit trail — and it
                only covers the display it is running on.
              </p>
            </div>
            <div className="limit">
              <h4>It needs the camera pointed at the room</h4>
              <p>
                No camera, no shield. If permission is denied or the lens is covered, the
                console says so out loud instead of pretending to protect you.
              </p>
            </div>
            <div className="limit">
              <h4>Counting is not identity</h4>
              <p>
                Two faces means two faces. It cannot tell your manager from a stranger, cannot
                unlock anything, and is not an authentication factor.
              </p>
            </div>
            <div className="limit">
              <h4>A phone camera is outside its reach</h4>
              <p>
                On macOS and Windows the desktop build asks the OS to exclude the curtain from
                screen recording and screenshots while it is up — that is OS-mediated, not
                magic. A phone pointed at your display, a mirror behind you, or a capture taken
                after the shield lifts still bypass it. Speed bump with telemetry, not a vault.
              </p>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="spread" style={{ alignItems: "flex-end", marginBottom: 18 }}>
            <div className="section-head" style={{ marginBottom: 0 }}>
              <span className="eyebrow">the audit trail</span>
              <h2>Recent sessions</h2>
            </div>
            <span className="pill">
              <Server style={{ width: 12, height: 12 }} />
              {backend === "postgres" ? "postgres" : "in-memory"} store
            </span>
          </div>

          <div className="panel">
            {recent.length === 0 ? (
              <div className="panel-body">
                <div className="empty-state">
                  No sessions yet.{" "}
                  <Link href="/guard" style={{ color: "var(--mint)" }}>
                    Arm the guard
                  </Link>{" "}
                  to create the first one — it takes one click and a camera permission.
                </div>
              </div>
            ) : (
              recent.map((session) => (
                <div key={session.code} className="session-row">
                  <span className="session-code">{session.code}</span>
                  <span className="dim grow" style={{ fontSize: 13 }}>
                    {session.label}
                  </span>
                  <span className="mono muted" style={{ fontSize: 11 }}>
                    {session.settings.sensitivity} · {formatDuration(session.settings.holdMs)} hold
                  </span>
                  <span className="mono muted" style={{ fontSize: 11 }}>
                    {formatClock(session.createdAt)}
                  </span>
                  <span
                    className={`pill ${session.shield === "shielded" ? "pill-safe" : "pill-blue"}`}
                    style={{ fontSize: 9.5 }}
                  >
                    {session.shield === "shielded" ? "shielded" : "clear"}
                  </span>
                  <Link href={`/report/${session.code}`} className="btn btn-sm btn-ghost">
                    Report
                  </Link>
                  <Link href={`/room/${session.code}`} className="btn btn-sm">
                    Monitor
                  </Link>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="section">
          <div className="panel">
            <div
              className="panel-body"
              style={{
                padding: "38px 34px",
                display: "grid",
                gridTemplateColumns: "minmax(0,1fr) auto",
                gap: 22,
                alignItems: "center",
              }}
            >
              <div>
                <h2
                  style={{
                    fontSize: "clamp(24px,3vw,34px)",
                    letterSpacing: "-0.03em",
                    marginBottom: 10,
                  }}
                >
                  Arm it, then walk a colleague behind your chair.
                </h2>
                <p className="dim" style={{ maxWidth: "62ch" }}>
                  The guard console runs the detector, shows the live face count, and blurs the
                  document on stage. Open the monitor on your phone to watch the count change
                  from the other side of the room — or hit the kill switch from there.
                </p>
              </div>
              <div className="row" style={{ flexWrap: "wrap" }}>
                <Link href="/guard" className="btn btn-primary btn-lg">
                  <ShieldCheck style={{ width: 16, height: 16 }} />
                  Arm the guard
                </Link>
                <Link href="/room" className="btn btn-lg">
                  Open monitor
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>

      <footer className="footer">
        <div className="container footer-inner">
          <div className="row" style={{ gap: 12 }}>
            <span className="brand" style={{ fontSize: 13.5 }}>
              <span className="brand-mark" style={{ width: 20, height: 20, borderRadius: 6 }}>
                <ShieldCheck style={{ width: 12, height: 12 }} />
              </span>
              Watched
            </span>
            <span className="mono">v1.0 · static-first, fullstack where it counts</span>
          </div>
          <div className="row wrap" style={{ gap: 18 }}>
            <span className="row" style={{ gap: 6 }}>
              <Server style={{ width: 13, height: 13 }} />
              {backend === "postgres" ? "Postgres audit trail" : "ephemeral store (set DATABASE_URL)"}
            </span>
            <span className="row" style={{ gap: 6 }}>
              <Lock style={{ width: 13, height: 13 }} /> 0 frames uploaded
            </span>
            <Link href="/api/health" className="row" style={{ gap: 6 }}>
              <Download style={{ width: 13, height: 13 }} /> /api/health
            </Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
