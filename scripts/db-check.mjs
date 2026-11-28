#!/usr/bin/env node
/**
 * Proves a Postgres URL is good *before* you put it in Vercel.
 *
 *   DATABASE_URL="postgresql://…" npm run db:check
 *
 * Checks: connection, schema (applies db/schema.sql, idempotent), a session
 * round-trip through the real columns, and that the columns are still derived
 * state only. Leaves no rows behind.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { neon } from "@neondatabase/serverless";

const repoRoot = path.resolve(import.meta.dirname, "..");
const ALPHABET = "23456789CDFGHJKMNPQRTVWXYZ";

function log(ok, message, detail = "") {
  console.log(`  ${ok ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗\x1b[0m"} ${message}${detail ? ` — ${detail}` : ""}`);
  return ok;
}

async function loadEnvFile(file) {
  try {
    const text = await readFile(file, "utf8");
    for (const line of text.split("\n")) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/.exec(line);
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
    }
  } catch {
    /* no env file, fine */
  }
}

function newCode() {
  let code = "";
  for (let i = 0; i < 6; i += 1) code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return code;
}

await loadEnvFile(path.join(repoRoot, ".env.local"));
await loadEnvFile(path.join(repoRoot, ".env"));

const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.WATCHED_DATABASE_URL;

if (!url) {
  console.log("\nwatched · database check\n");
  log(false, "no DATABASE_URL set");
  console.log(`
  Put the connection string in the environment for this command, or in .env.local:

    DATABASE_URL="postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/watched?sslmode=require" npm run db:check

  Where to get it: Neon dashboard → your project → Connect → "Pooled connection"
  (the host ends in -pooler). Then add the same value to Vercel:
    Project → Settings → Environment Variables → DATABASE_URL (Production)
  and redeploy. /api/health will report storage: "postgres".
`);
  process.exit(1);
}

const host = (() => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
})();

console.log(`\nwatched · database check against ${url.replace(/:\/\/[^@]*@/, "://***@")}\n`);

if (!/(^|\.)neon\.tech$/.test(host)) {
  log(
    false,
    `host "${host || "unparseable"}" is not a Neon endpoint`,
    "this app uses Neon's HTTP driver (https://<host>/sql), so plain Postgres over TCP will not answer",
  );
  console.log(`
  Use the pooled connection string from console.neon.tech (Connect → Pooled
  connection). If you must keep another provider, the store needs a TCP client —
  that is a code change, not a setting.
`);
  process.exit(1);
}

const sql = neon(url);
const started = Date.now();
let failures = 0;
function check(condition, message, detail) {
  if (!log(condition, message, detail)) failures += 1;
  return condition;
}

try {
  const ping = await sql`SELECT 1 AS ok`;
  check(ping[0]?.ok === 1, "connection works", `${Date.now() - started}ms`);
} catch (error) {
  check(false, "connection failed", error.message);
  console.log("\n  Fix the URL (pooler host, sslmode=require) and try again.\n");
  process.exit(1);
}

const schemaPath = path.join(repoRoot, "db", "schema.sql");
const schemaText = await readFile(schemaPath, "utf8");
const statements = schemaText
  .split(";")
  .map((statement) => statement.replace(/--[^\n]*/g, "").trim())
  .filter((statement) => statement && !/^begin$|^commit$/i.test(statement));

try {
  for (const statement of statements) await sql.query(statement);
  check(true, `schema applied (${statements.length} statements, idempotent)`);
} catch (error) {
  check(false, "schema failed to apply", error.message);
}

const tables = await sql`
  SELECT table_name FROM information_schema.tables
  WHERE table_schema = 'public' AND table_name IN ('watched_sessions', 'watched_events')
  ORDER BY table_name
`;
check(
  tables.map((row) => row.table_name).join(",") === "watched_events,watched_sessions",
  "both tables exist",
  tables.map((row) => row.table_name).join(", ") || "none",
);

const columns = await sql`
  SELECT column_name, data_type FROM information_schema.columns
  WHERE table_schema = 'public'
`;
const forbidden = columns.filter((row) => /image|frame|crop|photo|embedding|vector/i.test(row.column_name));
check(forbidden.length === 0, "no column can hold a pixel", forbidden.map((row) => row.column_name).join(", "));
check(
  !columns.some((row) => row.data_type === "bytea"),
  "no bytea columns",
);

const code = newCode();
try {
  const inserted = await sql`
    INSERT INTO watched_sessions (code, label, revision) VALUES (${code}, ${"db check · throwaway"}, 1)
    RETURNING code, shield, created_at
  `;
  check(inserted[0]?.code === code && inserted[0]?.shield === "clear", "can write a session");

  await sql`
    INSERT INTO watched_events (code, kind, face_count, shield, message, detail)
    VALUES (${code}, ${"shield_engaged"}, ${2}, ${"shielded"}, ${"2 faces in frame — db check"}, ${JSON.stringify({ responseMs: 128 })}::jsonb)
  `;
  const events = await sql`
    SELECT id, kind, detail, at FROM watched_events WHERE code = ${code} ORDER BY id
  `;
  check(
    events.length === 1 && events[0].kind === "shield_engaged" && events[0].detail?.responseMs === 128,
    "can write and read an incident (jsonb + timestamptz round-trip)",
  );
} catch (error) {
  check(false, "write/read round-trip failed", error.message);
} finally {
  await sql`DELETE FROM watched_sessions WHERE code = ${code}`;
  const leftovers = await sql`SELECT 1 FROM watched_sessions WHERE code = ${code}`;
  check(leftovers.length === 0, "left no rows behind");
}

if (failures === 0) {
  console.log(`
\x1b[32m  this database is ready\x1b[0m

  Next: add the same value to Vercel (Settings → Environment Variables →
  DATABASE_URL, Production) and redeploy. Then check
  /api/health → "storage": "postgres".
`);
  process.exit(0);
}

console.log(`\n\x1b[31m  ${failures} check(s) failed\x1b[0m — fix the above before deploying.\n`);
process.exit(1);
