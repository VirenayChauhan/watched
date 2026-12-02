import { json } from "@/lib/api";
import { databaseUrl } from "@/lib/store/postgres";

export const dynamic = "force-dynamic";

/** GET /api/health — which store am I talking to? */
export async function GET() {
  const hasDatabase = Boolean(databaseUrl());
  return json({
    ok: true,
    product: "Watched",
    storage: hasDatabase ? "postgres" : "memory",
    ephemeral: !hasDatabase,
    note: hasDatabase
      ? "Telemetry is persisted in Postgres. Frames never leave the browser."
      : "No DATABASE_URL set: sessions live in this process only. Set DATABASE_URL (Neon) for persistence.",
    detector: {
      model: "MediaPipe BlazeFace (short range)",
      location: "self-hosted at /mediapipe",
      runs: "on-device, WASM + WebGL",
    },
    time: new Date().toISOString(),
  });
}
