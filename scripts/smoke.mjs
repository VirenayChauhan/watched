#!/usr/bin/env node
/**
 * Full-stack smoke test. No browser needed — this exercises the API contract the
 * guard console depends on, including the parts that make the privacy claim real.
 *
 *   npm run dev            # in one terminal
 *   npm run smoke          # in another
 *
 * Env: BASE_URL (default http://localhost:3000)
 */

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
let passed = 0;
const failures = [];

function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } else {
    failures.push(name);
    console.log(`  \x1b[31m✗\x1b[0m ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function json(path, init) {
  const response = await fetch(`${BASE}${path}`, init);
  const body = await response.json().catch(() => null);
  return { response, body };
}

function post(path, payload, method = "POST") {
  return json(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function main() {
  console.log(`\nwatched · smoke test against ${BASE}\n`);

  const health = await json("/api/health");
  check("health responds", health.response.ok && health.body?.ok === true);
  check(
    `storage backend reported (${health.body?.storage})`,
    ["memory", "postgres"].includes(health.body?.storage),
  );

  const created = await post("/api/sessions", { label: "smoke · node" });
  const code = created.body?.session?.code;
  check("session created", created.response.status === 201 && Boolean(code), `status ${created.response.status}`);
  check("pairing code is human-typable", /^[2-9CDFGHJKMNPQRTVWXYZ]{6}$/.test(code ?? ""), code);
  check("session starts clear", created.body?.session?.shield === "clear");
  check("audit trail opens with session_start", created.body?.events?.[0]?.kind === "session_start");

  const ingest = await post(`/api/sessions/${code}/events`, {
    events: [
      { kind: "faces_seen", faceCount: 1, shield: "clear", message: "1 face in frame" },
      {
        kind: "shield_engaged",
        faceCount: 2,
        shield: "shielded",
        message: "2 faces in frame — blurred in 88ms",
        detail: { responseMs: 88, policy: "balanced", triggerAt: 2 },
      },
    ],
  });
  check("telemetry accepted", ingest.response.status === 201);
  check("session state follows telemetry", ingest.body?.session?.shield === "shielded");
  check("events are returned with server ids", (ingest.body?.events ?? []).every((event) => event.id > 0));

  const rogue = await post(`/api/sessions/${code}/events`, {
    events: [
      {
        kind: "faces_seen",
        faceCount: 1,
        shield: "clear",
        message: "smuggling a frame",
        image: "data:image/jpeg;base64,AAAA",
      },
    ],
  });
  check(
    "frames are rejected by the schema (422)",
    rogue.response.status === 422,
    `status ${rogue.response.status}`,
  );

  const snapshot = await json(`/api/sessions/${code}`);
  check("snapshot exposes stats", snapshot.body?.stats?.avgResponseMs === 88, JSON.stringify(snapshot.body?.stats));
  check("peak faces tracked", snapshot.body?.stats?.peakFaces === 2);

  const released = await post(`/api/sessions/${code}/events`, {
    events: [
      {
        kind: "shield_released",
        faceCount: 1,
        shield: "clear",
        message: "Room calm for 2.2s — document visible again",
        detail: { shieldedForMs: 4000 },
      },
    ],
  });
  check("shield release recorded", released.body?.session?.shield === "clear");

  const strict = await post(`/api/sessions/${code}`, { sensitivity: "strict" }, "PATCH");
  check("policy can be changed remotely", strict.body?.session?.settings?.sensitivity === "strict");

  const panic = await post(`/api/sessions/${code}`, { panic: true }, "PATCH");
  check("kill switch increments panicSeq", panic.body?.session?.panicSeq === 1);
  check("kill switch shields the device", panic.body?.session?.shield === "shielded");
  check(
    "kill switch is written to the audit trail",
    (panic.body?.events ?? []).some((event) => event.kind === "panic"),
  );

  // Server-Sent Events: the monitor's live channel.
  const controller = new AbortController();
  const stream = await fetch(`${BASE}/api/sessions/${code}/stream`, { signal: controller.signal });
  check("stream upgrades to text/event-stream", stream.headers.get("content-type")?.includes("text/event-stream"));
  const reader = stream.body?.getReader();
  let sawSession = false;
  if (reader) {
    const decoder = new TextDecoder();
    const deadline = Date.now() + 6000;
    let buffer = "";
    while (Date.now() < deadline && !sawSession) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      for (const line of buffer.split("\n")) {
        if (!line.startsWith("data: ")) continue;
        try {
          const payload = JSON.parse(line.slice(6));
          if (payload?.session?.code === code) sawSession = true;
        } catch {
          /* hello frame */
        }
      }
    }
    controller.abort();
  }
  check("stream delivers the session state", sawSession);

  const csv = await fetch(`${BASE}/api/sessions/${code}/export?format=csv`);
  const csvText = await csv.text();
  check("csv export is downloadable", csv.headers.get("content-type")?.includes("text/csv"));
  check("csv header is present", csvText.startsWith("event_id,at,kind,label,faces,shield,message,detail"));
  check("csv carries the incident", csvText.includes("shield_engaged"));

  const report = await fetch(`${BASE}/report/${code}`);
  const reportHtml = await report.text();
  check("report page renders", report.ok && reportHtml.includes(code));
  check("report states zero frames uploaded", /never collected|0 frames|frames, crops/i.test(reportHtml));

  const monitor = await fetch(`${BASE}/room/${code}`);
  check("monitor page renders", monitor.ok);

  const missing = await json(`/api/sessions/ZZZZZZ`);
  check("unknown codes 404 cleanly", missing.response.status === 404);

  const guard = await fetch(`${BASE}/guard`);
  check("guard console renders", guard.ok);

  console.log(`\n${passed} checks passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log(`\nfailed: ${failures.join(", ")}`);
    process.exit(1);
  }
  console.log(`\nSession ${code} → ${BASE}/report/${code}`);
}

main().catch((error) => {
  console.error("\nsmoke test crashed:", error);
  process.exit(1);
});
