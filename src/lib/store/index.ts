import { memoryStore } from "@/lib/store/memory";
import { createPostgresStore, databaseUrl } from "@/lib/store/postgres";
import { computeStats } from "@/lib/stats";
import type { SessionSnapshot, WatchStore } from "@/lib/types";

/**
 * One entry point for persistence. Postgres when a connection string exists
 * (Vercel + Neon), in-process memory otherwise (local dev, previews, tests).
 */
let cached: { store: WatchStore; key: string } | null = null;

function keyFor(url: string | null) {
  return url ? `pg:${url}` : "memory";
}

export function getStore(): WatchStore {
  const url = databaseUrl();
  const key = keyFor(url);
  if (cached && cached.key === key) return cached.store;
  const store = url ? createPostgresStore(url) : memoryStore;
  cached = { store, key };
  return store;
}

export function storageBackend(): "postgres" | "memory" {
  return databaseUrl() ? "postgres" : "memory";
}

export async function loadSnapshot(
  code: string,
  limit = 200,
): Promise<SessionSnapshot | null> {
  const store = getStore();
  const session = await store.getSession(code);
  if (!session) return null;
  const events = await store.listEvents(code, limit);
  return {
    session,
    events,
    stats: computeStats(session, events),
    storage: store.backend,
  };
}
