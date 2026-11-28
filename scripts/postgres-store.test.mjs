/**
 * The durable audit trail is the fix for "my report link 404s": with
 * `DATABASE_URL` set, sessions live in Postgres instead of a lambda's memory.
 *
 * Neon is Postgres over HTTP, so this test runs the **real adapter** — real
 * schema, real SQL, real pg-types parsing — against PGlite behind a Neon-shaped
 * fetch shim. No database, no credentials, no network.
 *
 * Run with: npm run test:store
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { applySqlFile, startNeonShim } from "./dev/pglite-neon.mjs";

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`  \x1b[31m✗\x1b[0m ${name} — ${error.message}`);
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`  \x1b[31m✗\x1b[0m ${name} — ${error.message}`);
  }
}

function eq(actual, expected, label = "") {
  if (actual !== expected) throw new Error(`${label} expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function ok(value, label = "") {
  if (!value) throw new Error(`${label} expected truthy, got ${JSON.stringify(value)}`);
}

const repoRoot = path.resolve(import.meta.dirname, "..");

console.log("\nwatched · postgres audit trail (PGlite behind a Neon HTTP shim)\n");

const shim = await startNeonShim();

// The adapter reads this lazily, so it only has to look like a Neon URL. The
// shim never dials it.
process.env.DATABASE_URL =
  "postgresql://watched:test@ep-watched-test-123456.us-east-2.aws.neon.tech/watched?sslmode=require";

const { createPostgresStore } = await import("../src/lib/store/postgres.ts");

/** A fresh module-level init cache per simulated process. */
function coldStore() {
  globalThis.__watchedPgSchemas = undefined;
  globalThis.__watchedPgReady = undefined;
  return createPostgresStore(process.env.DATABASE_URL);
}

await testAsync("the committed db/schema.sql is valid Postgres", async () => {
  const sqlText = await readFile(path.join(repoRoot, "db", "schema.sql"), "utf8");
  const applied = await applySqlFile(shim.db, sqlText);
  ok(applied >= 4, `applied ${applied} statements`);
  const tables = await shim.db.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
  );
  eq(
    tables.rows.map((row) => row.table_name).join(","),
    "watched_events,watched_sessions",
    "tables",
  );
});

const store = coldStore();

await testAsync("adapter reports itself as postgres", async () => {
  eq(store.backend, "postgres");
});

await testAsync("init() applies the schema and is idempotent", async () => {
  await store.init();
  await store.init();
  const again = coldStore();
  await again.init(); // a second cold process against the same database
});

let code = null;

await testAsync("createSession writes a row with defaults", async () => {
  const session = await store.createSession({ label: "postgres test" });
  code = session.code;
  ok(/^[2-9CDFGHJKMNPQRTVWXYZ]{6}$/.test(code), `code ${code}`);
  eq(session.shield, "clear");
  eq(session.revision, 1);
  eq(session.label, "postgres test");
  eq(session.settings.sensitivity, "balanced");
  eq(session.settings.holdMs, 2200, "preset hold");
  ok(!Number.isNaN(Date.parse(session.createdAt)), "createdAt is a real timestamp");
});

await testAsync("appendEvents inserts the incident and moves the session", async () => {
  const result = await store.appendEvents(code, [
    {
      kind: "shield_engaged",
      faceCount: 2,
      shield: "shielded",
      message: "2 faces in frame — blurred in 143ms",
      detail: { responseMs: 143, triggerAt: 2, policy: "balanced" },
    },
    {
      kind: "shield_released",
      faceCount: 0,
      shield: "clear",
      message: "Room calm for 2s — document visible again",
      detail: { shieldedForMs: 4200 },
    },
  ]);
  ok(result, "appendEvents returned");
  eq(result.events.length, 2);
  eq(result.session.shield, "clear", "session follows the last event");
  eq(result.session.faceCount, 0);
  ok(result.session.revision > 1, "revision bumped");
});

await testAsync("events read back typed, ordered and with detail intact", async () => {
  const events = await store.listEvents(code, 50);
  eq(events.length, 2, "count");
  eq(events[0].kind, "shield_engaged", "oldest first");
  eq(events[0].faceCount, 2);
  eq(events[0].detail?.responseMs, 143, "jsonb round-trip");
  ok(Number.isFinite(events[0].id), "id is a number, not a string");
  ok(!Number.isNaN(Date.parse(events[0].at)), "at is a real timestamp");
});

await testAsync("policy changes apply the preset hold window", async () => {
  const updated = await store.updateSettings(code, { sensitivity: "strict" });
  eq(updated.settings.sensitivity, "strict");
  eq(updated.settings.holdMs, 1800, "strict preset");
});

await testAsync("the phone's kill switch bumps panic_seq", async () => {
  const panicked = await store.panic(code);
  eq(panicked.shield, "shielded");
  eq(panicked.panicSeq, 1);
});

await testAsync("closing a session stamps ended_at once", async () => {
  const ended = await store.endSession(code);
  ok(ended.endedAt, "endedAt set");
  const again = await store.endSession(code);
  eq(again.endedAt, ended.endedAt, "COALESCE keeps the first timestamp");
});

await testAsync("a *different* lambda sees the same session and report data", async () => {
  // This is the bug being fixed: without DATABASE_URL the second process has no
  // idea what the first one wrote, so /report/<code> says "expired".
  const otherLambda = coldStore();
  const session = await otherLambda.getSession(code);
  ok(session, "session found");
  eq(session.code, code);
  const events = await otherLambda.listEvents(code, 50);
  eq(events.length, 2, "audit trail survived the hop");
  const recent = await otherLambda.listSessions(5);
  ok(
    recent.some((entry) => entry.code === code),
    "listed for the landing page",
  );
});

await testAsync("unknown codes return null instead of throwing", async () => {
  eq(await store.getSession("ZZZZZZ"), null);
  eq((await store.listEvents("ZZZZZZ")).length, 0, "no events");
  eq(await store.panic("ZZZZZZ"), null);
});

await testAsync("the schema still has nowhere to store a pixel", async () => {
  const columns = await shim.db.query(
    `SELECT table_name, column_name, data_type
     FROM information_schema.columns
     WHERE table_schema = 'public'
     ORDER BY table_name, ordinal_position`,
  );
  const names = columns.rows.map((row) => `${row.table_name}.${row.column_name}`);
  const typeList = [...new Set(columns.rows.map((row) => row.data_type))].sort();
  ok(!names.some((name) => /image|frame|crop|photo|embedding|vector|identity/i.test(name)), names.join(" "));
  ok(!typeList.includes("bytea"), `no bytea columns (found ${typeList.join(", ")})`);
  ok(names.includes("watched_events.detail"), "detail is jsonb, counts only");
});

await shim.close();

console.log(
  failures.length === 0
    ? `\n\x1b[32m${passed}/${passed} postgres checks passed\x1b[0m\n`
    : `\n\x1b[31m${failures.length} failed\x1b[0m: ${failures.join(", ")}\n`,
);

process.exit(failures.length === 0 ? 0 : 1);
