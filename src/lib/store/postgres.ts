import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { newCode } from "@/lib/codes";
import { SENSITIVITY_POLICY } from "@/lib/types";
import type {
  AppendResult,
  CreateSessionInput,
  NewEvent,
  Session,
  SessionSettings,
  ShieldState,
  WatchEvent,
  WatchStore,
} from "@/lib/types";

/**
 * Postgres adapter (Neon serverless / any Postgres via the HTTP driver).
 *
 * Only derived state lives here: face counts, shield transitions, policy.
 * No pixels, no crops, no embeddings — the schema has nowhere to put them.
 */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS watched_sessions (
  code        text PRIMARY KEY,
  label       text NOT NULL DEFAULT 'Guarded device',
  source      text NOT NULL DEFAULT 'camera',
  sensitivity text NOT NULL DEFAULT 'balanced',
  hold_ms     integer NOT NULL DEFAULT 2200,
  face_count  integer NOT NULL DEFAULT 0,
  shield      text NOT NULL DEFAULT 'clear',
  panic_seq   integer NOT NULL DEFAULT 0,
  revision    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  ended_at    timestamptz
);

CREATE TABLE IF NOT EXISTS watched_events (
  id         bigserial PRIMARY KEY,
  code       text NOT NULL REFERENCES watched_sessions(code) ON DELETE CASCADE,
  kind       text NOT NULL,
  face_count integer NOT NULL DEFAULT 0,
  shield     text NOT NULL DEFAULT 'clear',
  message    text NOT NULL DEFAULT '',
  detail     jsonb,
  at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS watched_events_code_idx ON watched_events (code, id DESC);
CREATE INDEX IF NOT EXISTS watched_sessions_created_idx ON watched_sessions (created_at DESC);
`;

type SessionRow = {
  code: string;
  label: string;
  source: string;
  sensitivity: string;
  hold_ms: number;
  face_count: number;
  shield: string;
  panic_seq: number;
  revision: number;
  created_at: string | Date;
  updated_at: string | Date;
  ended_at: string | Date | null;
};

type EventRow = {
  id: string | number;
  code: string;
  kind: string;
  face_count: number;
  shield: string;
  message: string;
  detail: Record<string, unknown> | null;
  at: string | Date;
};

declare global {
  // eslint-disable-next-line no-var
  var __watchedPgReady: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var __watchedPgSchemas: Set<string> | undefined;
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function rowToSession(row: SessionRow): Session {
  return {
    code: row.code,
    label: row.label,
    source: row.source === "simulation" ? "simulation" : "camera",
    settings: {
      sensitivity: (["relaxed", "balanced", "strict"] as const).includes(
        row.sensitivity as "balanced",
      )
        ? (row.sensitivity as SessionSettings["sensitivity"])
        : "balanced",
      holdMs: row.hold_ms,
    },
    faceCount: row.face_count,
    shield: row.shield === "shielded" ? "shielded" : "clear",
    panicSeq: row.panic_seq,
    revision: row.revision,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    endedAt: row.ended_at ? toIso(row.ended_at) : null,
  };
}

function rowToEvent(row: EventRow): WatchEvent {
  return {
    id: Number(row.id),
    code: row.code,
    kind: row.kind as WatchEvent["kind"],
    faceCount: row.face_count,
    shield: row.shield === "shielded" ? "shielded" : "clear",
    message: row.message,
    detail: row.detail ?? null,
    at: toIso(row.at),
  };
}

export function databaseUrl(): string | null {
  return (
    process.env.DATABASE_URL ??
    process.env.POSTGRES_URL ??
    process.env.WATCHED_DATABASE_URL ??
    null
  );
}

export function createPostgresStore(url: string): WatchStore {
  let client: NeonQueryFunction<false, false> | null = null;

  function sql() {
    if (!client) client = neon(url);
    return client;
  }

  async function init() {
    globalThis.__watchedPgSchemas ??= new Set();
    if (globalThis.__watchedPgSchemas.has(url)) return;
    globalThis.__watchedPgReady ??= (async () => {
      await sql()`SELECT 1`;
      for (const statement of SCHEMA.split(";").map((s) => s.trim()).filter(Boolean)) {
        await sql().query(statement);
      }
    })();
    await globalThis.__watchedPgReady;
    globalThis.__watchedPgSchemas.add(url);
  }

  return {
    backend: "postgres",
    init,

    async createSession(input: CreateSessionInput) {
      await init();
      const settings: SessionSettings = {
        sensitivity: input.settings?.sensitivity ?? "balanced",
        holdMs:
          input.settings?.holdMs ??
          SENSITIVITY_POLICY[input.settings?.sensitivity ?? "balanced"].holdMs,
      };
      const label = input.label?.slice(0, 60) || "Guarded device";

      for (let attempt = 0; attempt < 4; attempt += 1) {
        const code = newCode();
        const rows = (await sql()`
          INSERT INTO watched_sessions (code, label, source, sensitivity, hold_ms, revision)
          VALUES (${code}, ${label}, ${input.source ?? "camera"}, ${settings.sensitivity}, ${settings.holdMs}, 1)
          ON CONFLICT (code) DO NOTHING
          RETURNING *
        `) as unknown as SessionRow[];
        if (rows[0]) return rowToSession(rows[0]);
      }
      throw new Error("Could not allocate a fresh session code");
    },

    async getSession(code) {
      await init();
      const rows = (await sql()`
        SELECT * FROM watched_sessions WHERE code = ${code} LIMIT 1
      `) as unknown as SessionRow[];
      return rows[0] ? rowToSession(rows[0]) : null;
    },

    async listSessions(limit = 12) {
      await init();
      const rows = (await sql()`
        SELECT * FROM watched_sessions ORDER BY created_at DESC LIMIT ${limit}
      `) as unknown as SessionRow[];
      return rows.map(rowToSession);
    },

    async listEvents(code, limit = 200) {
      await init();
      const rows = (await sql()`
        SELECT * FROM watched_events
        WHERE code = ${code}
        ORDER BY id DESC
        LIMIT ${limit}
      `) as unknown as EventRow[];
      return rows.map(rowToEvent).reverse();
    },

    async appendEvents(code, incoming: NewEvent[]): Promise<AppendResult | null> {
      await init();
      if (incoming.length === 0) {
        const session = await this.getSession(code);
        return session ? { session, events: [] } : null;
      }

      const payload = incoming.map((event) => ({
        kind: event.kind,
        faceCount: Math.max(0, Math.min(32, Math.round(event.faceCount))),
        shield: event.shield,
        message: event.message.slice(0, 240),
        detail: event.detail ?? null,
      }));

      const rows = (await sql()`
        INSERT INTO watched_events (code, kind, face_count, shield, message, detail)
        SELECT ${code}, e->>'kind', (e->>'faceCount')::int, e->>'shield', e->>'message', e->'detail'
        FROM jsonb_array_elements(${JSON.stringify(payload)}::jsonb) AS e
        RETURNING *
      `) as unknown as EventRow[];

      const events = rows.map(rowToEvent).sort((a, b) => a.id - b.id);
      const latest = events[events.length - 1];

      const updated = (await sql()`
        UPDATE watched_sessions
        SET face_count = ${latest.faceCount},
            shield = ${latest.shield},
            revision = revision + 1,
            updated_at = now()
        WHERE code = ${code}
        RETURNING *
      `) as unknown as SessionRow[];

      if (!updated[0]) return null;
      return { session: rowToSession(updated[0]), events };
    },

    async updateSettings(code, settings) {
      await init();
      const session = await this.getSession(code);
      if (!session) return null;
      const sensitivity = settings.sensitivity ?? session.settings.sensitivity;
      const holdMs =
        settings.holdMs ??
        (settings.sensitivity ? SENSITIVITY_POLICY[sensitivity].holdMs : session.settings.holdMs);

      const rows = (await sql()`
        UPDATE watched_sessions
        SET sensitivity = ${sensitivity},
            hold_ms = ${holdMs},
            revision = revision + 1,
            updated_at = now()
        WHERE code = ${code}
        RETURNING *
      `) as unknown as SessionRow[];
      return rows[0] ? rowToSession(rows[0]) : null;
    },

    async setShield(code, shield: ShieldState) {
      await init();
      const rows = (await sql()`
        UPDATE watched_sessions
        SET shield = ${shield}, revision = revision + 1, updated_at = now()
        WHERE code = ${code}
        RETURNING *
      `) as unknown as SessionRow[];
      return rows[0] ? rowToSession(rows[0]) : null;
    },

    async panic(code) {
      await init();
      const rows = (await sql()`
        UPDATE watched_sessions
        SET shield = 'shielded', panic_seq = panic_seq + 1, revision = revision + 1, updated_at = now()
        WHERE code = ${code}
        RETURNING *
      `) as unknown as SessionRow[];
      return rows[0] ? rowToSession(rows[0]) : null;
    },

    async endSession(code) {
      await init();
      const rows = (await sql()`
        UPDATE watched_sessions
        SET ended_at = COALESCE(ended_at, now()), revision = revision + 1, updated_at = now()
        WHERE code = ${code}
        RETURNING *
      `) as unknown as SessionRow[];
      return rows[0] ? rowToSession(rows[0]) : null;
    },
  };
}
