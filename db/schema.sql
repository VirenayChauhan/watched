-- Watched audit trail. Derived state only: counts, transitions, policy.
-- There is deliberately no column for an image, a crop, or an identity.
BEGIN;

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

COMMIT;
