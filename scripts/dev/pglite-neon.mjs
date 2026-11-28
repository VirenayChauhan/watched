/**
 * A Neon-shaped fetch shim in front of PGlite (real Postgres compiled to WASM).
 *
 * The app's Postgres adapter talks to Neon over HTTP via `@neondatabase/serverless`,
 * so there is no TCP socket to point at a local database. This shim implements the
 * same request/response contract over PGlite, which lets the real adapter — real
 * schema, real SQL, real types — run in CI with no database and no credentials.
 *
 * Two details of that protocol matter and are easy to get wrong:
 *   - rows travel as arrays (`Neon-Array-Mode: true`) and are mapped to objects by
 *     the client, so field order and `dataTypeID`s must be exact;
 *   - values are Postgres *text* (`Neon-Raw-Text-Output: true`), which is parsed by
 *     pg-types. An ISO-8601 timestamp with 'T'/'Z' parses to null there; the text
 *     format with a space and a '+00' offset parses correctly.
 */
import { PGlite } from "@electric-sql/pglite";
import { neonConfig } from "@neondatabase/serverless";

function toPostgresText(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return value.toISOString().replace("T", " ").replace("Z", "+00");
  }
  if (typeof value === "boolean") return value ? "t" : "f";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function commandOf(query) {
  return query.trim().split(/\s+/)[0].toUpperCase();
}

export async function startNeonShim() {
  const db = new PGlite();

  async function runQuery(entry) {
    const result = await db.query(entry.query, entry.params ?? []);
    const fields = (result.fields ?? []).map((field, index) => ({
      name: field.name ?? `column_${index}`,
      dataTypeID: field.dataTypeID ?? 25,
    }));
    const rows = (result.rows ?? []).map((row) => fields.map((field) => toPostgresText(row[field.name])));
    return {
      command: commandOf(entry.query),
      rowCount: result.affectedRows ?? rows.length,
      fields,
      rows,
    };
  }

  neonConfig.fetchFunction = async (_input, init) => {
    const body = JSON.parse(init.body);
    if (Array.isArray(body.queries)) {
      const results = [];
      for (const entry of body.queries) results.push(await runQuery(entry));
      return Response.json({ results });
    }
    return Response.json(await runQuery(body));
  };

  return {
    db,
    async close() {
      await db.close();
    },
  };
}

/** Runs a committed .sql file statement by statement, the way psql would. */
export async function applySqlFile(db, sqlText) {
  const statements = sqlText
    .split(";")
    .map((statement) => statement.replace(/--[^\n]*/g, "").trim())
    .filter(Boolean);
  for (const statement of statements) {
    await db.query(statement);
  }
  return statements.length;
}
