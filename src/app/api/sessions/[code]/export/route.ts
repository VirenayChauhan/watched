import { arrayBufferResponse, codeFromParam, fail } from "@/lib/api";
import { loadSnapshot } from "@/lib/store";
import { EVENT_LABELS } from "@/lib/types";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string }> };

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** GET /api/sessions/:code/export?format=json|csv */
export async function GET(request: Request, ctx: Ctx) {
  const code = codeFromParam((await ctx.params).code);
  const format = new URL(request.url).searchParams.get("format") ?? "json";
  const snapshot = await loadSnapshot(code, 300);
  if (!snapshot) return fail(404, "No session with that code");

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");

  if (format === "csv") {
    const header = [
      "event_id",
      "at",
      "kind",
      "label",
      "faces",
      "shield",
      "message",
      "detail",
    ];
    const rows = snapshot.events.map((event) =>
      [
        event.id,
        event.at,
        event.kind,
        EVENT_LABELS[event.kind] ?? event.kind,
        event.faceCount,
        event.shield,
        event.message,
        event.detail ? JSON.stringify(event.detail) : "",
      ]
        .map(csvCell)
        .join(","),
    );
    return arrayBufferResponse(
      [header.join(","), ...rows].join("\n"),
      `watched-${code}-${stamp}.csv`,
      "text/csv; charset=utf-8",
    );
  }

  return arrayBufferResponse(
    JSON.stringify(
      {
        product: "Watched",
        format: "watched.session.v1",
        exportedAt: new Date().toISOString(),
        note: "Derived telemetry only. No frames, crops, embeddings, or identities are recorded by design.",
        session: snapshot.session,
        stats: snapshot.stats,
        events: snapshot.events,
      },
      null,
      2,
    ),
    `watched-${code}-${stamp}.json`,
    "application/json; charset=utf-8",
  );
}
