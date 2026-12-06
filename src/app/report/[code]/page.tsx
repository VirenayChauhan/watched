import type { Metadata } from "next";
import Link from "next/link";
import { ReportExport } from "@/components/ReportExport";
import { SiteHeader } from "@/components/SiteHeader";
import {
  Activity,
  ArrowRight,
  Check,
  Clock,
  Eye,
  Lock,
  Server,
  ShieldCheck,
} from "@/components/icons";
import { normalizeCode } from "@/lib/codes";
import { formatClock, formatDuration } from "@/lib/stats";
import { getStore, loadSnapshot } from "@/lib/store";
import { EVENT_LABELS, resolvePolicy, type EventKind } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const code = normalizeCode((await params).code);
  return { title: `Report ${code} — Watched` };
}

const TONE_BY_KIND: Partial<Record<EventKind, "danger" | "warn" | "safe">> = {
  shield_engaged: "danger",
  panic: "danger",
  manual_peek: "danger",
  faces_seen: "warn",
  camera_lost: "warn",
  shield_released: "safe",
  session_start: "safe",
  camera_restored: "safe",
};

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

export default async function ReportPage({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  const snapshot = await loadSnapshot(code, 300);
  const recent = snapshot ? [] : await getStore().listSessions(5);

  if (!snapshot) {
    return (
      <main>
        <SiteHeader right={<Link className="btn btn-primary btn-sm" href="/guard">Arm the guard</Link>} />
        <div className="container report-shell">
          <div className="panel" style={{ maxWidth: 640 }}>
            <div className="panel-body stack">
              <span className="pill pill-warn">404 · no such session</span>
              <h1 style={{ fontSize: 28, letterSpacing: "-0.02em" }}>
                That report has expired.
              </h1>
              <p className="dim">
                Session <span className="mono">{code}</span> is not in this store. On the
                zero-config build, sessions live in the server process and disappear on
                restart — set <span className="mono">DATABASE_URL</span> to keep the audit
                trail in Postgres.
              </p>
              <div className="row">
                <Link className="btn btn-primary" href="/guard">
                  Start a new session
                  <ArrowRight style={{ width: 15, height: 15 }} />
                </Link>
                <Link className="btn btn-ghost" href="/room">
                  Try another code
                </Link>
              </div>

              {recent.length > 0 ? (
                <div className="stack" style={{ gap: 8 }}>
                  <span className="eyebrow">sessions this instance still remembers</span>
                  {recent.map((entry) => (
                    <div key={entry.code} className="session-row">
                      <span className="session-code">{entry.code}</span>
                      <span className="dim grow" style={{ fontSize: 12.5 }}>
                        {entry.label}
                      </span>
                      <Link className="btn btn-sm" href={`/report/${entry.code}`}>
                        open report
                      </Link>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </main>
    );
  }

  const { session, events, stats } = snapshot;
  const policy = resolvePolicy(session.settings);
  const duration = (session.endedAt ? Date.parse(session.endedAt) : Date.now()) - Date.parse(session.createdAt);
  const chartEvents = events.slice(-70);
  const peak = Math.max(2, ...chartEvents.map((event) => event.faceCount));

  return (
    <main>
      <SiteHeader
        right={
          <>
            <Link href={`/room/${session.code}`} className="btn btn-sm">
              <Eye style={{ width: 14, height: 14 }} />
              Monitor
            </Link>
            <Link href="/guard" className="btn btn-primary btn-sm">
              New session
            </Link>
          </>
        }
      />

      <div className="container report-shell">
        <div className="report-head">
          <div>
            <span className="eyebrow">session report · derived telemetry only</span>
            <h1>
              {session.label}
              <span className="mono" style={{ color: "var(--accent)", marginLeft: 12, fontSize: "0.6em", letterSpacing: "0.12em" }}>
                {session.code}
              </span>
            </h1>
            <div className="report-meta">
              <span>opened {formatDateTime(session.createdAt)}</span>
              <span>{session.endedAt ? `closed ${formatDateTime(session.endedAt)}` : "still armed"}</span>
              <span>duration {formatDuration(duration)}</span>
              <span>policy {session.settings.sensitivity}</span>
              <span>store {snapshot.storage}</span>
            </div>
          </div>
          <div className="row wrap">
            <ReportExport code={session.code} />
            <Link className="btn btn-primary" href="/guard">
              Arm again
              <ArrowRight style={{ width: 15, height: 15 }} />
            </Link>
          </div>
        </div>

        <div className="report-layout">
          <div className="stack" style={{ gap: 16 }}>
            <section className="panel">
              <div className="panel-body">
                <div className="stat-grid three">
                  <div className="stat">
                    <div className="l">incidents</div>
                    <div className="v">{stats.incidents}</div>
                    <div className="s">shield engagements, overrides, kill switch</div>
                  </div>
                  <div className="stat">
                    <div className="l">peak faces</div>
                    <div className="v">{stats.peakFaces}</div>
                    <div className="s">nobody was identified</div>
                  </div>
                  <div className="stat">
                    <div className="l">shielded</div>
                    <div className="v">{formatDuration(stats.shieldedMs)}</div>
                    <div className="s">document hidden from the room</div>
                  </div>
                  <div className="stat">
                    <div className="l">detect → blur</div>
                    <div className="v">
                      {stats.avgResponseMs !== null ? `${stats.avgResponseMs} ms` : "—"}
                    </div>
                    <div className="s">mean, measured in-tab</div>
                  </div>
                  <div className="stat">
                    <div className="l">events</div>
                    <div className="v">{stats.eventCount}</div>
                    <div className="s">append-only lines</div>
                  </div>
                  <div className="stat">
                    <div className="l">uploaded</div>
                    <div className="v">0</div>
                    <div className="s">frames, crops, embeddings</div>
                  </div>
                </div>
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <span className="panel-title">
                  <Activity style={{ width: 14, height: 14 }} />
                  face count over the session
                </span>
                <span className="row" style={{ gap: 12 }}>
                  <span className="row mono" style={{ gap: 5, fontSize: 10, color: "var(--muted)" }}>
                    <i style={{ width: 8, height: 8, background: "rgba(255,255,255,.25)", borderRadius: 2 }} />
                    clear
                  </span>
                  <span className="row mono" style={{ gap: 5, fontSize: 10, color: "var(--muted)" }}>
                    <i style={{ width: 8, height: 8, background: "var(--amber)", borderRadius: 2 }} />
                    shielded
                  </span>
                </span>
              </div>
              <div className="panel-body">
                <div className="bar-chart" role="img" aria-label="Face count per logged event">
                  {chartEvents.map((event) => (
                    <div
                      key={event.id}
                      className="bar"
                      data-shielded={event.shield === "shielded"}
                      style={{ height: `${Math.max(4, (event.faceCount / peak) * 100)}%` }}
                      title={`${formatClock(event.at)} · ${EVENT_LABELS[event.kind]} · ${event.faceCount} face(s)`}
                    />
                  ))}
                </div>
                <div className="spread mono muted" style={{ fontSize: 10, marginTop: 8 }}>
                  <span>{formatClock(stats.firstSeenAt)}</span>
                  <span>{chartEvents.length} samples · {peak} peak</span>
                  <span>{formatClock(stats.lastEventAt)}</span>
                </div>
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <span className="panel-title">
                  <Clock style={{ width: 14, height: 14 }} />
                  event log
                </span>
                <span className="pill" style={{ fontSize: 9.5 }}>
                  newest last
                </span>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table className="event-table">
                  <thead>
                    <tr>
                      <th>time</th>
                      <th>event</th>
                      <th>faces</th>
                      <th>shield</th>
                      <th>detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((event) => (
                      <tr key={event.id}>
                        <td className="t">{formatClock(event.at)}</td>
                        <td>
                          <span className="kind-tag" data-tone={TONE_BY_KIND[event.kind]}>
                            {EVENT_LABELS[event.kind]}
                          </span>
                        </td>
                        <td className="mono">{event.faceCount}</td>
                        <td className="mono">{event.shield}</td>
                        <td>
                          {event.message}
                          {event.detail?.responseMs !== undefined ? (
                            <span className="mono muted"> · {String(event.detail.responseMs)}ms</span>
                          ) : null}
                          {event.detail?.shieldedForMs !== undefined ? (
                            <span className="mono muted">
                              {" "}
                              · hidden {formatDuration(Number(event.detail.shieldedForMs))}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <aside className="side">
            <section className="panel">
              <div className="panel-head">
                <span className="panel-title" style={{ color: "var(--accent)" }}>
                  <Lock style={{ width: 13, height: 13 }} />
                  privacy receipt
                </span>
              </div>
              <div className="panel-body stack" style={{ gap: 12 }}>
                <p className="muted" style={{ fontSize: 12, margin: 0 }}>
                  What this report is made of — verified by the schema, not by policy.
                </p>
                <ul className="trust-list" data-tone="always">
                  <li>
                    <Check /> Face counts, 0–32
                  </li>
                  <li>
                    <Check /> Shield transitions and their latency
                  </li>
                  <li>
                    <Check /> Policy changes and manual overrides
                  </li>
                </ul>
                <div style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                  <span className="panel-title" style={{ color: "var(--red)" }}>
                    never collected
                  </span>
                  <ul className="trust-list" data-tone="never" style={{ marginTop: 10 }}>
                    <li>
                      <Check /> Frames, crops, video, audio
                    </li>
                    <li>
                      <Check /> Face embeddings or identities
                    </li>
                    <li>
                      <Check /> What was on the screen
                    </li>
                  </ul>
                </div>
                <p className="mono muted" style={{ fontSize: 10.5, margin: 0 }}>
                  schema watched.session.v1 · POST bodies are .strict() validated
                </p>
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <span className="panel-title">
                  <ShieldCheck style={{ width: 13, height: 13 }} />
                  configuration
                </span>
              </div>
              <div className="panel-body">
                <div className="kv">
                  <span>policy</span>
                  <span className="v">{session.settings.sensitivity}</span>
                </div>
                <div className="kv">
                  <span>trigger</span>
                  <span className="v">≥ {policy.triggerAt} face{policy.triggerAt === 1 ? "" : "s"}</span>
                </div>
                <div className="kv">
                  <span>release at</span>
                  <span className="v">≤ {policy.releaseAt}</span>
                </div>
                <div className="kv">
                  <span>hold window</span>
                  <span className="v">{formatDuration(session.settings.holdMs)}</span>
                </div>
                <div className="kv">
                  <span>source</span>
                  <span className="v">{session.source}</span>
                </div>
                <div className="kv">
                  <span>storage</span>
                  <span className="v">{snapshot.storage}</span>
                </div>
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <span className="panel-title">
                  <Server style={{ width: 13, height: 13 }} />
                  take it with you
                </span>
              </div>
              <div className="panel-body stack" style={{ gap: 8 }}>
                <ReportExport code={session.code} block />
                <Link className="btn btn-block btn-ghost" href={`/room/${session.code}`}>
                  <Eye style={{ width: 14, height: 14 }} />
                  reopen live monitor
                </Link>
              </div>
            </section>

            <p className="muted" style={{ fontSize: 11, padding: "0 4px", margin: 0 }}>
              Honest limit: this shield covered one browser tab. Screenshots, other
              applications, and anything behind you are outside its reach.
            </p>
          </aside>
        </div>
      </div>
    </main>
  );
}
