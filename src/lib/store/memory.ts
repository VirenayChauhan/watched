import { newCode } from "@/lib/codes";
import {
  SENSITIVITY_POLICY,
  type AppendResult,
  type CreateSessionInput,
  type NewEvent,
  type Session,
  type SessionSettings,
  type ShieldState,
  type WatchEvent,
  type WatchStore,
} from "@/lib/types";

interface MemoryDB {
  sessions: Map<string, Session>;
  events: Map<string, WatchEvent[]>;
  nextEventId: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __watchedMemoryDB: MemoryDB | undefined;
}

function db(): MemoryDB {
  if (!globalThis.__watchedMemoryDB) {
    globalThis.__watchedMemoryDB = {
      sessions: new Map(),
      events: new Map(),
      nextEventId: 1,
    };
  }
  return globalThis.__watchedMemoryDB;
}

const MAX_SESSIONS = 250;
const MAX_EVENTS_PER_SESSION = 500;

function nowIso() {
  return new Date().toISOString();
}

function defaults(settings?: Partial<SessionSettings>): SessionSettings {
  const sensitivity = settings?.sensitivity ?? "balanced";
  return {
    sensitivity,
    holdMs: settings?.holdMs ?? SENSITIVITY_POLICY[sensitivity].holdMs,
  };
}

/**
 * Ephemeral store: perfect for `npm run dev`, demos, and tests. On Vercel every
 * lambda gets its own copy, which is why the app prefers Postgres in production.
 */
export const memoryStore: WatchStore = {
  backend: "memory",

  async init() {
    db();
  },

  async createSession(input: CreateSessionInput) {
    const store = db();
    // Keep the demo tidy: oldest sessions fall out once we hit the cap.
    if (store.sessions.size >= MAX_SESSIONS) {
      const oldest = [...store.sessions.values()].sort((a, b) =>
        a.createdAt < b.createdAt ? -1 : 1,
      )[0];
      if (oldest) {
        store.sessions.delete(oldest.code);
        store.events.delete(oldest.code);
      }
    }

    let code = newCode();
    while (store.sessions.has(code)) code = newCode();

    const session: Session = {
      code,
      label: input.label?.slice(0, 60) || "Guarded device",
      source: input.source ?? "camera",
      settings: defaults(input.settings),
      faceCount: 0,
      shield: "clear",
      panicSeq: 0,
      revision: 1,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      endedAt: null,
    };

    store.sessions.set(code, session);
    store.events.set(code, []);
    return session;
  },

  async getSession(code) {
    return db().sessions.get(code) ?? null;
  },

  async listSessions(limit = 12) {
    return [...db().sessions.values()]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, limit);
  },

  async listEvents(code, limit = 200) {
    const events = db().events.get(code) ?? [];
    return events.slice(-limit);
  },

  async appendEvents(code, incoming: NewEvent[]): Promise<AppendResult | null> {
    const store = db();
    const session = store.sessions.get(code);
    if (!session) return null;

    const list = store.events.get(code) ?? [];
    const created: WatchEvent[] = incoming.map((event) => ({
      id: store.nextEventId++,
      code,
      kind: event.kind,
      faceCount: Math.max(0, Math.min(32, Math.round(event.faceCount))),
      shield: event.shield,
      message: event.message.slice(0, 240),
      detail: event.detail ?? null,
      at: nowIso(),
    }));

    const latest = created[created.length - 1];
    const next: Session = {
      ...session,
      faceCount: latest.faceCount,
      shield: latest.shield,
      revision: session.revision + 1,
      updatedAt: latest.at,
    };

    store.events.set(code, [...list, ...created].slice(-MAX_EVENTS_PER_SESSION));
    store.sessions.set(code, next);
    return { session: next, events: created };
  },

  async updateSettings(code, settings) {
    const store = db();
    const session = store.sessions.get(code);
    if (!session) return null;
    const merged = defaults({ ...session.settings, ...settings });
    const next: Session = {
      ...session,
      settings: merged,
      revision: session.revision + 1,
      updatedAt: nowIso(),
    };
    store.sessions.set(code, next);
    return next;
  },

  async setShield(code, shield: ShieldState) {
    const store = db();
    const session = store.sessions.get(code);
    if (!session) return null;
    const next: Session = {
      ...session,
      shield,
      revision: session.revision + 1,
      updatedAt: nowIso(),
    };
    store.sessions.set(code, next);
    return next;
  },

  async panic(code) {
    const store = db();
    const session = store.sessions.get(code);
    if (!session) return null;
    const next: Session = {
      ...session,
      shield: "shielded",
      panicSeq: session.panicSeq + 1,
      revision: session.revision + 1,
      updatedAt: nowIso(),
    };
    store.sessions.set(code, next);
    return next;
  },

  async endSession(code) {
    const store = db();
    const session = store.sessions.get(code);
    if (!session) return null;
    const next: Session = {
      ...session,
      endedAt: session.endedAt ?? nowIso(),
      revision: session.revision + 1,
      updatedAt: nowIso(),
    };
    store.sessions.set(code, next);
    return next;
  },
};
