import { codeFromParam, fail, handleError, json } from "@/lib/api";
import { getStore } from "@/lib/store";
import { eventsBodySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string }> };

/**
 * POST /api/sessions/:code/events
 *
 * The only write path for device telemetry. Bodies are `.strict()`-validated,
 * so unknown keys (a frame, a crop, a name) are a 422 rather than a silent write.
 */
export async function POST(request: Request, ctx: Ctx) {
  try {
    const code = codeFromParam((await ctx.params).code);
    const raw = await request.json();
    const { events } = eventsBodySchema.parse(raw);

    const result = await getStore().appendEvents(code, events);
    if (!result) return fail(404, "No session with that code");

    return json(
      { session: result.session, events: result.events },
      { status: 201 },
    );
  } catch (error) {
    return handleError(error);
  }
}
