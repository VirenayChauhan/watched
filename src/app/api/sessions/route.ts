import { fail, handleError, json } from "@/lib/api";
import { loadSnapshot, getStore } from "@/lib/store";
import { createSessionBodySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** POST /api/sessions — arm a new guarded session. */
export async function POST(request: Request) {
  try {
    const raw = await request.json().catch(() => ({}));
    const body = createSessionBodySchema.parse(raw);
    const store = getStore();

    const created = await store.createSession(body);
    await store.appendEvents(created.code, [
      {
        kind: "session_start",
        faceCount: 0,
        shield: "clear",
        message: `Guard armed on ${created.label} · ${created.source} input · ${created.settings.sensitivity} policy`,
        detail: {
          sensitivity: created.settings.sensitivity,
          holdMs: created.settings.holdMs,
          source: created.source,
        },
        clientAt: new Date().toISOString(),
      },
    ]);

    const snapshot = await loadSnapshot(created.code);
    return json(
      {
        ...snapshot,
        urls: {
          guard: "/guard",
          monitor: `/room/${created.code}`,
          report: `/report/${created.code}`,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleError(error);
  }
}

/** GET /api/sessions — recent sessions, newest first. */
export async function GET(request: Request) {
  try {
    const limitParam = new URL(request.url).searchParams.get("limit");
    const limit = Math.max(1, Math.min(50, Number(limitParam ?? 10) || 10));
    const sessions = await getStore().listSessions(limit);
    return json({ sessions, storage: getStore().backend });
  } catch (error) {
    return handleError(error);
  }
}

export async function OPTIONS() {
  return fail(405, "Method not allowed");
}
