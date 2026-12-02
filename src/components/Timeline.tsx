import { formatClock } from "@/lib/stats";
import { EVENT_LABELS, type WatchEvent } from "@/lib/types";

function toneFor(event: WatchEvent): "danger" | "warn" | "safe" | undefined {
  switch (event.kind) {
    case "shield_engaged":
    case "panic":
    case "manual_peek":
      return "danger";
    case "faces_seen":
      return event.faceCount >= 2 ? "warn" : undefined;
    case "shield_released":
    case "session_start":
    case "camera_restored":
      return "safe";
    case "camera_lost":
      return "warn";
    default:
      return undefined;
  }
}

export function Timeline({
  events,
  limit = 9,
  empty = "Nothing logged yet. The guard writes its first entry when the room changes.",
}: {
  events: WatchEvent[];
  limit?: number;
  empty?: string;
}) {
  const recent = [...events].slice(-limit).reverse();

  if (recent.length === 0) {
    return <div className="timeline-empty">{empty}</div>;
  }

  return (
    <div className="timeline">
      {recent.map((event) => (
        <div key={event.id} className="timeline-item" data-tone={toneFor(event)}>
          <span className="timeline-time">{formatClock(event.at)}</span>
          <span className="timeline-msg">
            <b>{EVENT_LABELS[event.kind] ?? event.kind}</b>
            {event.message}
            {event.kind === "faces_seen" && event.faceCount > 0 ? (
              <span className="mono" style={{ marginLeft: 6, color: "var(--muted)" }}>
                ({event.faceCount})
              </span>
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}
