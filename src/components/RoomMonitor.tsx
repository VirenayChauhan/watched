"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { copyText } from "@/lib/browser";
import { pageBy } from "@/lib/pageSwipe";
import { HandControl } from "@/components/HandControl";
import { Timeline } from "@/components/Timeline";
import {
  Activity,
  Alert,
  ArrowRight,
  Camera,
  Check,
  Clock,
  Copy,
  Eye,
  Fingerprint,
  Lock,
  Refresh,
  Server,
  ShieldCheck,
  Terminal,
} from "@/components/icons";
import { formatClock, formatDuration } from "@/lib/stats";
import {
  EVENT_LABELS,
  resolvePolicy,
  type SessionSnapshot,
  type Sensitivity,
  type WatchEvent,
} from "@/lib/types";

interface Sample {
  t: number;
  faces: number;
  shielded: boolean;
}

function mergeEvents(previous: WatchEvent[], incoming: WatchEvent[]): WatchEvent[] {
  if (incoming.length === 0) return previous;
  const seen = new Set(previous.map((event) => event.id));
  const next = [...previous];
  for (const event of incoming) {
    if (!seen.has(event.id)) {
      seen.add(event.id);
      next.push(event);
    }
  }
  return next.sort((a, b) => a.id - b.id).slice(-300);
}

function Sparkline({ samples }: { samples: Sample[] }) {
  const width = 100;
  const height = 32;
  const data = samples.length > 1 ? samples : [{ t: 0, faces: 0, shielded: false }];
  const max = Math.max(2, ...data.map((sample) => sample.faces));
  const stepX = width / Math.max(1, data.length - 1);
  const points = data.map((sample, index) => {
    const x = index * stepX;
    const y = height - (sample.faces / max) * (height - 4) - 2;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  const area = `M0,${height} L${points.join(" L")} L${width},${height} Z`;
  const alert = data.some((sample) => sample.shielded);

  return (
    <svg
      className="spark"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label="Face count over time"
    >
      <defs>
        <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={alert ? "rgba(255,184,77,0.42)" : "rgba(78,240,168,0.36)"} />
          <stop offset="100%" stopColor="transparent" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#sparkFill)" stroke="none" />
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke={alert ? "var(--amber)" : "var(--mint)"}
        strokeWidth="0.9"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function RoomMonitor({ initial }: { initial: SessionSnapshot }) {
  const [snapshot, setSnapshot] = useState<SessionSnapshot>(initial);
  const [connection, setConnection] = useState<"connecting" | "live" | "offline" | "gone">(
    "connecting",
  );
  const [samples, setSamples] = useState<Sample[]>([]);
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [holdDraft, setHoldDraft] = useState<number | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const revisionRef = useRef(initial.session.revision);

  const { session, stats } = snapshot;
  const policy = useMemo(() => resolvePolicy(session.settings), [session.settings]);

  const flashMessage = useCallback((text: string) => {
    setFlash(text);
    window.setTimeout(() => setFlash(null), 3200);
  }, []);

  // Live stream.
  useEffect(() => {
    const source = new EventSource(`/api/sessions/${session.code}/stream`);

    source.onopen = () => setConnection("live");
    source.onerror = () => setConnection("offline");
    source.addEventListener("gone", () => setConnection("gone"));
    source.onmessage = (message) => {
      try {
        const data = JSON.parse(message.data) as SessionSnapshot;
        setConnection("live");
        setSnapshot((previous) => ({
          ...previous,
          session: data.session,
          events: mergeEvents(previous.events, data.events),
          stats: data.stats ?? previous.stats,
          storage: data.storage ?? previous.storage,
        }));
        if (data.events?.some((event) => event.kind === "panic")) {
          flashMessage("Kill switch acknowledged — the guarded tab is shielded.");
        }
      } catch {
        /* ignore */
      }
    };

    return () => source.close();
  }, [session.code, flashMessage]);

  // Sample the face count whenever the session revision moves.
  useEffect(() => {
    if (session.revision === revisionRef.current && samples.length > 0) return;
    revisionRef.current = session.revision;
    setSamples((previous) =>
      [
        ...previous,
        {
          t: Date.now(),
          faces: session.faceCount,
          shielded: session.shield === "shielded",
        },
      ].slice(-90),
    );
  }, [session.revision, session.faceCount, session.shield, samples.length]);

  // Pairing QR for a phone on the same network / deployment.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mod = await import("qrcode");
        const url = `${window.location.origin}/room/${session.code}`;
        const dataUrl = await mod.default.toDataURL(url, {
          margin: 1,
          width: 320,
          color: { dark: "#05070b", light: "#ffffff" },
        });
        if (!cancelled) setQr(dataUrl);
      } catch {
        /* QR is a nicety, not a dependency */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session.code]);

  const patch = useCallback(
    async (body: Record<string, unknown>) => {
      setBusy(true);
      try {
        const response = await fetch(`/api/sessions/${session.code}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()) as SessionSnapshot;
        setSnapshot(data);
      } catch {
        flashMessage("That command did not reach the guard. Retry in a second.");
      } finally {
        setBusy(false);
      }
    },
    [session.code, flashMessage],
  );

  const copyLink = useCallback(async () => {
    const copiedNow = await copyText(`${window.location.origin}/room/${session.code}`);
    if (copiedNow) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
      flashMessage(`Monitor link copied — or type ${session.code} on the other device.`);
    } else {
      flashMessage(`Clipboard blocked here. The code is ${session.code} — open /room/${session.code} there.`);
    }
  }, [session.code, flashMessage]);

  const shielded = session.shield === "shielded";
  const lastIncident = [...snapshot.events].reverse().find((event) => event.kind === "shield_engaged");

  return (
    <div className="monitor-shell">
      <div className="guard-topbar">
        <div className="row wrap" style={{ gap: 14 }}>
          <Link href="/" className="brand">
            <span className="brand-mark">
              <ShieldCheck />
            </span>
            Watched
          </Link>
          <span className="pill">
            <Eye style={{ width: 12, height: 12 }} />
            room
            <b className="mono" style={{ letterSpacing: "0.16em", color: "var(--ink)" }}>
              {session.code}
            </b>
          </span>
          <span
            className={`pill ${
              connection === "live" ? "pill-safe" : connection === "gone" ? "pill-danger" : "pill-warn"
            }`}
          >
            <span className="dot live" />
            {connection === "gone" ? "session gone" : connection === "live" ? "live" : "reconnecting"}
          </span>
          <span className="pill">
            <Camera style={{ width: 12, height: 12 }} />
            {session.label}
          </span>
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn btn-sm btn-ghost" onClick={copyLink} type="button">
            {copied ? <Check style={{ width: 14, height: 14 }} /> : <Copy style={{ width: 14, height: 14 }} />}
            {copied ? "copied" : "share monitor"}
          </button>
          <Link className="btn btn-sm" href={`/report/${session.code}`}>
            <Server style={{ width: 14, height: 14 }} />
            report
          </Link>
          <Link className="btn btn-sm btn-primary" href="/guard">
            arm another
            <ArrowRight style={{ width: 14, height: 14 }} />
          </Link>
        </div>
      </div>

      <div className="monitor-grid">
        <div className="stack" style={{ gap: 16 }}>
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">
                <Activity style={{ width: 14, height: 14 }} />
                faces in room
              </span>
              <span className={`pill ${shielded ? "pill-safe" : session.faceCount > 1 ? "pill-warn" : "pill-blue"}`}>
                <span className="dot live" />
                {shielded ? "shield engaged" : "clear"}
              </span>
            </div>
            <div className="panel-body stack" style={{ gap: 18 }}>
              <div className="spread" style={{ alignItems: "flex-end" }}>
                <div className="big-count">
                  <span className="n" data-alert={session.faceCount >= policy.triggerAt && !shielded}>
                    {session.faceCount}
                  </span>
                  <span className="unit">
                    face{session.faceCount === 1 ? "" : "s"}
                    <br />
                    in frame
                  </span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div className="mono muted" style={{ fontSize: 10.5, letterSpacing: "0.12em" }}>
                    LAST CHANGE
                  </div>
                  <div className="mono" style={{ fontSize: 15 }}>
                    {formatClock(stats.lastEventAt)}
                  </div>
                  <div className="mono muted" style={{ fontSize: 10.5, letterSpacing: "0.12em", marginTop: 8 }}>
                    SHIELD
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: 15, color: shielded ? "var(--mint)" : "var(--ink-2)" }}
                  >
                    {shielded ? "blurred" : "visible"}
                  </div>
                </div>
              </div>

              <Sparkline samples={samples} />

              <div className="stat-grid">
                <div className="stat">
                  <div className="l">incidents</div>
                  <div className="v">{stats.incidents}</div>
                  <div className="s">shield + override</div>
                </div>
                <div className="stat">
                  <div className="l">peak faces</div>
                  <div className="v">{stats.peakFaces}</div>
                  <div className="s">highest count seen</div>
                </div>
                <div className="stat">
                  <div className="l">shielded time</div>
                  <div className="v">{formatDuration(stats.shieldedMs)}</div>
                  <div className="s">document hidden</div>
                </div>
                <div className="stat">
                  <div className="l">detect → blur</div>
                  <div className="v">{stats.avgResponseMs !== null ? `${stats.avgResponseMs}ms` : "—"}</div>
                  <div className="s">measured on device</div>
                </div>
              </div>

              {lastIncident ? (
                <div
                  className="row"
                  style={{
                    gap: 10,
                    padding: "10px 12px",
                    border: "1px solid rgba(255,184,77,0.28)",
                    background: "var(--amber-soft)",
                    borderRadius: 10,
                  }}
                >
                  <Alert style={{ width: 15, height: 15, color: "var(--amber)" }} />
                  <span style={{ fontSize: 12.5, color: "var(--ink-2)" }}>
                    Last incident {formatClock(lastIncident.at)} — {lastIncident.message}
                  </span>
                </div>
              ) : null}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">
                <Clock style={{ width: 14, height: 14 }} />
                audit trail
              </span>
              <span className="pill" style={{ fontSize: 9.5 }}>
                {snapshot.events.length} entries · {snapshot.storage}
              </span>
            </div>
            <div className="panel-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
              <Timeline events={snapshot.events} limit={14} />
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">
                <Terminal style={{ width: 14, height: 14 }} />
                what this monitor can see
              </span>
              <span className="pill pill-safe" style={{ fontSize: 9.5 }}>
                0 frames
              </span>
            </div>
            <div className="panel-body">
              <pre className="codeblock">{JSON.stringify(
                {
                  code: session.code,
                  faceCount: session.faceCount,
                  shield: session.shield,
                  policy: session.settings,
                  events: (snapshot.events[snapshot.events.length - 1] ?? null) && {
                    kind: snapshot.events[snapshot.events.length - 1].kind,
                    at: snapshot.events[snapshot.events.length - 1].at,
                    faceCount: snapshot.events[snapshot.events.length - 1].faceCount,
                  },
                },
                null,
                2,
              )}</pre>
              <p className="muted" style={{ fontSize: 11.5, marginTop: 10 }}>
                This is the complete state a second device can pull. It is a count, a policy,
                and timestamps — nothing that could reconstruct your screen.
              </p>
            </div>
          </section>
        </div>

        <aside className="side">
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title" style={{ color: "var(--red)" }}>
                <Alert style={{ width: 13, height: 13 }} />
                remote kill switch
              </span>
            </div>
            <div className="panel-body">
              <button
                className="panic-btn"
                onClick={() => void patch({ panic: true })}
                disabled={busy || Boolean(session.endedAt)}
                type="button"
              >
                shield the screen
                <small>pins the blur for 9s · logged as an incident</small>
              </button>
              <p className="muted" style={{ fontSize: 11.5, marginTop: 12 }}>
                Useful when you can see the room but not the screen: from the doorway, one tap
                hides the document before anyone reads a line.
              </p>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">
                <ShieldCheck style={{ width: 13, height: 13 }} />
                policy
              </span>
              <span className="pill" style={{ fontSize: 9.5 }}>
                {policy.sensitivity}
              </span>
            </div>
            <div className="panel-body stack" style={{ gap: 14 }}>
              <div className="seg" style={{ width: "100%" }}>
                {(["relaxed", "balanced", "strict"] as const).map((option) => (
                  <button
                    key={option}
                    className="seg-btn grow"
                    data-active={session.settings.sensitivity === option}
                    onClick={() => void patch({ sensitivity: option satisfies Sensitivity })}
                    disabled={busy}
                    type="button"
                  >
                    {option}
                  </button>
                ))}
              </div>

              <div>
                <div className="spread" style={{ marginBottom: 6 }}>
                  <span className="muted" style={{ fontSize: 12 }}>
                    hold window
                  </span>
                  <span className="mono" style={{ fontSize: 12 }}>
                    {formatDuration(holdDraft ?? session.settings.holdMs)}
                  </span>
                </div>
                <input
                  className="range"
                  type="range"
                  min={400}
                  max={8000}
                  step={100}
                  value={holdDraft ?? session.settings.holdMs}
                  onChange={(event) => setHoldDraft(Number(event.target.value))}
                  onPointerUp={() => {
                    if (holdDraft === null) return;
                    void patch({ holdMs: holdDraft });
                    setHoldDraft(null);
                  }}
                  onKeyUp={() => {
                    if (holdDraft === null) return;
                    void patch({ holdMs: holdDraft });
                    setHoldDraft(null);
                  }}
                  aria-label="Shield hold window in milliseconds"
                />
                <p className="muted" style={{ fontSize: 11, marginTop: 6 }}>
                  How long the room must stay calm before the document reappears.
                </p>
              </div>

              <div>
                <div className="kv">
                  <span>trigger at</span>
                  <span className="v">≥ {policy.triggerAt} face{policy.triggerAt === 1 ? "" : "s"}</span>
                </div>
                <div className="kv">
                  <span>release at</span>
                  <span className="v">≤ {policy.releaseAt}</span>
                </div>
                <div className="kv">
                  <span>device</span>
                  <span className="v">{session.label}</span>
                </div>
                <div className="kv">
                  <span>source</span>
                  <span className="v">{session.source}</span>
                </div>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">
                <Fingerprint style={{ width: 13, height: 13 }} />
                pair a phone
              </span>
            </div>
            <div className="panel-body qr-card">
              {qr ? (
                <img src={qr} alt={`QR code for monitor ${session.code}`} width={148} height={148} />
              ) : (
                <div className="empty-state" style={{ padding: 18, width: 148, fontSize: 11 }}>
                  QR unavailable
                </div>
              )}
              <div className="pairing-code">{session.code}</div>
              <p className="muted" style={{ fontSize: 11, margin: 0 }}>
                Scan to open this monitor on the phone in your pocket, then walk away from the
                keyboard.
              </p>
            </div>
          </section>

          <section className="panel">
            <div className="panel-body stack" style={{ gap: 8 }}>
              <div className="kv">
                <span>session opened</span>
                <span className="v">{formatClock(session.createdAt)}</span>
              </div>
              <div className="kv">
                <span>last event</span>
                <span className="v">{formatClock(stats.lastEventAt)}</span>
              </div>
              <div className="kv">
                <span>events logged</span>
                <span className="v">{stats.eventCount}</span>
              </div>
              <div className="kv">
                <span>storage</span>
                <span className="v">{snapshot.storage}</span>
              </div>
              <div className="kv">
                <span>state</span>
                <span className="v">{session.endedAt ? "closed" : "armed"}</span>
              </div>
              <button
                className="btn btn-sm btn-ghost btn-block"
                onClick={() => window.location.reload()}
                type="button"
              >
                <Refresh style={{ width: 13, height: 13 }} />
                resync
              </button>
            </div>
          </section>

          <p className="muted" style={{ fontSize: 11, padding: "0 4px", margin: 0 }}>
            <Lock style={{ width: 11, height: 11, verticalAlign: -1 }} /> The monitor never
            receives video. Everything here is derived from {EVENT_LABELS.shield_engaged.toLowerCase()}{" "}
            and room-change events.
          </p>
        </aside>
      </div>

      {/* Hands, if you want them: the monitor is a long dashboard and a swipe is
          one screen of it, so the phone can sit on a stand across the desk. */}
      <HandControl onSwipe={pageBy} hint="swipe to move through the monitor" />

      {flash ? (
        <div className="toast-stack">
          <div className="toast" data-tone="warn">
            {flash}
          </div>
        </div>
      ) : null}
    </div>
  );
}
