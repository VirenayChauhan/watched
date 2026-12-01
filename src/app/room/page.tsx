import Link from "next/link";
import { HandControl } from "@/components/HandControl";
import { SiteHeader } from "@/components/SiteHeader";
import { RoomJoinForm } from "@/components/RoomJoinForm";
import { ArrowRight, Eye, Server, ShieldCheck } from "@/components/icons";
import { getStore, storageBackend } from "@/lib/store";
import { formatClock } from "@/lib/stats";

export const dynamic = "force-dynamic";

export const metadata = { title: "Room monitor — Watched" };

export default async function RoomIndexPage() {
  const sessions = await getStore().listSessions(8);

  return (
    <main>
      <SiteHeader
        right={
          <Link href="/guard" className="btn btn-primary btn-sm">
            Arm the guard
          </Link>
        }
      />
      <div className="container" style={{ paddingTop: 46, paddingBottom: 40 }}>
        <div style={{ maxWidth: "62ch" }}>
          <span className="eyebrow">second screen</span>
          <h1 style={{ fontSize: "clamp(30px,4vw,46px)", letterSpacing: "-0.03em", margin: "12px 0" }}>
            Watch the room from your phone.
          </h1>
          <p className="dim" style={{ fontSize: 16 }}>
            The monitor is the other half of the product: live face count, shield state, the
            audit trail, and a kill switch that blurs the guarded tab from across the room.
            Enter the code from the guard console — or pick a recent session below.
          </p>
        </div>

        <div className="grid-2" style={{ marginTop: 32, alignItems: "start" }}>
          <div className="panel">
            <div className="panel-head">
              <span className="panel-title">
                <Eye style={{ width: 14, height: 14 }} />
                join a room
              </span>
              <span className="pill">
                <Server style={{ width: 12, height: 12 }} />
                {storageBackend() === "postgres" ? "postgres" : "in-memory"}
              </span>
            </div>
            <div className="panel-body">
              <RoomJoinForm />
              <p className="muted" style={{ fontSize: 12, marginTop: 16 }}>
                The monitor reads the same append-only trail the guard writes. It never
                receives video — only counts and timestamps, so a stolen phone reveals nothing
                about what was on your screen.
              </p>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <span className="panel-title">
                <ShieldCheck style={{ width: 14, height: 14 }} />
                recent sessions
              </span>
            </div>
            {sessions.length === 0 ? (
              <div className="panel-body">
                <div className="empty-state">
                  No sessions yet.{" "}
                  <Link href="/guard" style={{ color: "var(--mint)" }}>
                    Arm the guard
                  </Link>{" "}
                  first.
                </div>
              </div>
            ) : (
              sessions.map((session) => (
                <div key={session.code} className="session-row">
                  <span className="session-code">{session.code}</span>
                  <span className="dim grow" style={{ fontSize: 12.5 }}>
                    {session.label}
                  </span>
                  <span className="mono muted" style={{ fontSize: 11 }}>
                    {formatClock(session.createdAt)}
                  </span>
                  <Link className="btn btn-sm btn-ghost" href={`/report/${session.code}`}>
                    report
                  </Link>
                  <Link className="btn btn-sm" href={`/room/${session.code}`}>
                    monitor <ArrowRight style={{ width: 13, height: 13 }} />
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* A server page cannot hand a function to a client component, so the
          swipe defaults to "page this document" inside HandControl. */}
      <HandControl hint="swipe to move through the page" />
    </main>
  );
}
