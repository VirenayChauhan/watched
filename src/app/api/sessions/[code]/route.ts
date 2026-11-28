import { codeFromParam, fail, handleError, json } from "@/lib/api";
import { loadSnapshot, getStore } from "@/lib/store";
import { patchSessionBodySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string }> };

/** GET /api/sessions/:code?since=<eventId>&limit=<n> */
export async function GET(request: Request, ctx: Ctx) {
  try {
    const code = codeFromParam((await ctx.params).code);
    const url = new URL(request.url);
    const since = Number(url.searchParams.get("since") ?? "0");
    const limit = Math.max(1, Math.min(300, Number(url.searchParams.get("limit") ?? 200) || 200));

    const snapshot = await loadSnapshot(code, limit);
    if (!snapshot) return fail(404, "No session with that code");

    if (since > 0) {
      return json({
        session: snapshot.session,
        stats: snapshot.stats,
        storage: snapshot.storage,
        events: snapshot.events.filter((event) => event.id > since),
      });
    }
    return json(snapshot);
  } catch (error) {
    return handleError(error);
  }
}

/**
 * PATCH /api/sessions/:code — policy changes and the remote kill switch.
 * Every mutation also writes an event, so the audit trail can't be edited away.
 */
export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const code = codeFromParam((await ctx.params).code);
    const body = patchSessionBodySchema.parse(await request.json());
    const store = getStore();
    const before = await store.getSession(code);
    if (!before) return fail(404, "No session with that code");

    if (body.panic) {
      await store.appendEvents(code, [
        {
          kind: "panic",
          faceCount: before.faceCount,
          shield: "shielded",
          message: "Remote kill switch pressed from the monitor",
          detail: { remote: true, previousShield: before.shield },
          clientAt: new Date().toISOString(),
        },
      ]);
      await store.panic(code);
    }

    if (body.shield && !body.panic) {
      await store.setShield(code, body.shield);
    }

    if (body.sensitivity || body.holdMs) {
      const updated = await store.updateSettings(code, {
        sensitivity: body.sensitivity,
        holdMs: body.holdMs,
      });
      if (updated) {
        await store.appendEvents(code, [
          {
            kind: "setting_changed",
            faceCount: updated.faceCount,
            shield: updated.shield,
            message: `Policy set to ${updated.settings.sensitivity} · shield at ${updated.settings.holdMs}ms hold`,
            detail: {
              sensitivity: updated.settings.sensitivity,
              holdMs: updated.settings.holdMs,
              previous: before.settings,
            },
            clientAt: new Date().toISOString(),
          },
        ]);
      }
    }

    const snapshot = await loadSnapshot(code);
    if (!snapshot) return fail(404, "No session with that code");
    return json(snapshot);
  } catch (error) {
    return handleError(error);
  }
}

/** DELETE /api/sessions/:code — close the session (keeps the audit trail). */
export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    const code = codeFromParam((await ctx.params).code);
    const store = getStore();
    const session = await store.getSession(code);
    if (!session) return fail(404, "No session with that code");

    await store.appendEvents(code, [
      {
        kind: "session_end",
        faceCount: session.faceCount,
        shield: session.shield,
        message: "Session closed by operator",
        detail: { durationMs: Date.now() - Date.parse(session.createdAt) },
        clientAt: new Date().toISOString(),
      },
    ]);
    const ended = await store.endSession(code);
    return json({ session: ended });
  } catch (error) {
    return handleError(error);
  }
}
