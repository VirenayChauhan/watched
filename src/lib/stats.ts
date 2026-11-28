import {
  INCIDENT_KINDS,
  SENSITIVITY_POLICY,
  type Session,
  type SessionStats,
  type WatchEvent,
} from "@/lib/types";

/**
 * Everything the product claims about a session is derived here from events,
 * so the numbers in the report can always be traced back to log lines.
 */
export function computeStats(session: Session, events: WatchEvent[]): SessionStats {
  let peakFaces = session.faceCount;
  let incidents = 0;
  let responseTotal = 0;
  let responseCount = 0;

  let shieldedSince: number | null = null;
  let shieldedMs = 0;

  for (const event of events) {
    const at = Date.parse(event.at);
    peakFaces = Math.max(peakFaces, event.faceCount);
    if (INCIDENT_KINDS.includes(event.kind)) incidents += 1;

    if (event.kind === "shield_engaged") {
      const measured = Number(event.detail?.responseMs);
      if (Number.isFinite(measured) && measured >= 0 && measured < 5000) {
        responseTotal += measured;
        responseCount += 1;
      }
      shieldedSince ??= at;
    }

    // The kill switch also hides the document; count it as shield time.
    if (event.kind === "panic") shieldedSince ??= at;

    if (event.kind === "shield_released" && shieldedSince !== null) {
      shieldedMs += Math.max(0, at - shieldedSince);
      shieldedSince = null;
    }
  }

  // Still shielded (no release yet): count from the last transition until now.
  if (shieldedSince !== null && session.shield === "shielded") {
    shieldedMs += Math.max(0, Date.now() - shieldedSince);
  } else if (shieldedSince !== null) {
    shieldedMs += Math.max(0, Date.parse(session.updatedAt) - shieldedSince);
  }

  const last = events[events.length - 1];

  return {
    eventCount: events.length,
    incidents,
    peakFaces,
    shieldedMs,
    avgResponseMs: responseCount > 0 ? Math.round(responseTotal / responseCount) : null,
    firstSeenAt: session.createdAt,
    lastEventAt: last?.at ?? session.updatedAt,
  };
}

export function policyForSummary(sensitivity: Session["settings"]["sensitivity"]) {
  return SENSITIVITY_POLICY[sensitivity] ?? SENSITIVITY_POLICY.balanced;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0s";
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours}h ${minutes % 60}m`;
  }
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  return `${seconds}s`;
}

/**
 * Session clocks are rendered in UTC on purpose: the report is server-rendered,
 * and a server/client timezone split would desynchronise hydration. UTC also
 * matches what an audit trail is supposed to look like.
 */
export function formatClock(iso: string, timeZone = "UTC"): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone,
  }).format(date);
}
