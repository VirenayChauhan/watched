import { codeFromParam, fail } from "@/lib/api";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Stay inside the shortest serverless limit (Hobby is 60s); the client's
// EventSource reconnects automatically, so the stream just re-opens.
export const maxDuration = 60;

type Ctx = { params: Promise<{ code: string }> };

/**
 * GET /api/sessions/:code/stream
 *
 * Server-Sent Events. The guarded device polls the stream and reacts to
 * `panic` events and policy changes; the monitor uses it for live counts.
 * We tail the store (rather than an in-memory bus) so it behaves the same on
 * Vercel, where two tabs can land on two different lambda instances.
 */
export async function GET(request: Request, ctx: Ctx) {
  const code = codeFromParam((await ctx.params).code);
  const store = getStore();

  const first = await store.getSession(code);
  if (!first) return fail(404, "No session with that code");

  const encoder = new TextEncoder();
  const startedAt = Date.now();
  let closed = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let busy = false;
  let lastRevision = -1;
  let lastEventId = 0;
  let tick = 0;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          stop();
        }
      };

      const stop = () => {
        if (closed) return;
        closed = true;
        if (timer) clearInterval(timer);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      send(`retry: 2500\n\n`);
      send(`event: hello\ndata: ${JSON.stringify({ code, at: new Date().toISOString() })}\n\n`);

      timer = setInterval(async () => {
        if (busy || closed) return;
        busy = true;
        try {
          const session = await store.getSession(code);
          if (!session) {
            send(`event: gone\ndata: {"reason":"session expired"}\n\n`);
            stop();
            return;
          }

          const events = await store.listEvents(code, 60);
          const fresh = events.filter((event) => event.id > lastEventId);

          if (session.revision !== lastRevision || fresh.length > 0) {
            lastRevision = session.revision;
            if (fresh.length > 0) {
              lastEventId = fresh[fresh.length - 1].id;
            }
            send(`data: ${JSON.stringify({ session, events: fresh })}\n\n`);
          } else if (tick % 15 === 0) {
            send(`: keep-alive\n\n`);
          }

          tick += 1;
          // Functions don't live forever; let the client reconnect cleanly.
          if (Date.now() - startedAt > 50 * 1000) stop();
        } catch (error) {
          send(`event: error\ndata: ${JSON.stringify({ message: String(error) })}\n\n`);
        } finally {
          busy = false;
        }
      }, 1000);

      request.signal.addEventListener("abort", stop);
    },
    cancel() {
      closed = true;
      if (timer) clearInterval(timer);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
