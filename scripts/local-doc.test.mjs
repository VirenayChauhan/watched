/**
 * Opening a real document is only convincing if the file genuinely stays on the
 * device. These checks cover the two things that could quietly break that:
 *
 *  1. what the app will and will not render (so a .docx never becomes an upload
 *     request by accident), and
 *  2. what crosses the wire when a document opens — a kind and a byte count,
 *     never the name, because "layoffs-2027.xlsx" is itself the secret.
 *
 * Run with: npm run test:doc
 */
import {
  MAX_LOCAL_DOC_BYTES,
  MAX_TEXT_CHARS,
  classifyDocument,
  clampText,
  documentOpenedDetail,
  documentOpenedMessage,
  extensionOf,
  formatBytes,
  trimForDisplay,
} from "../src/lib/local-doc.ts";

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

function eq(actual, expected, label = "") {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} expected ${e}, got ${a}`);
}

const file = (name, type = "", size = 240_000) => ({ name, type, size });

/* ------------------------------------------------------------------ routing */

test("a PDF by extension renders in the frame", () => {
  eq(classifyDocument(file("q4-statement.pdf", "application/pdf")), {
    ok: true,
    kind: "pdf",
    extension: "pdf",
  });
});

test("a PDF served as application/octet-stream still renders", () => {
  const verdict = classifyDocument(file("q4-statement.PDF", "application/octet-stream"));
  eq(verdict.ok, true);
  eq(verdict.kind, "pdf");
});

test("images get the image path, whatever the case of the extension", () => {
  eq(classifyDocument(file("selfie.JPEG", "image/jpeg")).kind, "image");
  eq(classifyDocument(file("shot", "image/webp")).kind, "image");
  eq(classifyDocument(file("chart.svg", "")).kind, "image");
});

test("text-like files are read, not framed", () => {
  for (const name of ["notes.txt", "payroll.csv", "rows.tsv", "payload.json", "run.log"]) {
    eq(classifyDocument(file(name)).kind, "text", name);
  }
});

test("an office file is refused with a reason a user can act on", () => {
  const verdict = classifyDocument(file("layoffs-2027.xlsx", "application/vnd.ms-excel"));
  eq(verdict.ok, false);
  if (!/PDF/.test(verdict.reason)) throw new Error(`reason should suggest a PDF: ${verdict.reason}`);
});

test("an unknown extension is refused rather than guessed", () => {
  const verdict = classifyDocument(file("firmware.bin"));
  eq(verdict.ok, false);
  if (!/\.bin/.test(verdict.reason)) throw new Error("reason should name the file type");
});

test("an empty file is refused", () => {
  eq(classifyDocument(file("empty.pdf", "application/pdf", 0)).ok, false);
});

test("an oversized file is refused before it reaches the DOM", () => {
  const verdict = classifyDocument(file("scan.pdf", "application/pdf", MAX_LOCAL_DOC_BYTES + 1));
  eq(verdict.ok, false);
  if (!/MB/.test(verdict.reason)) throw new Error(`reason should quote the limit: ${verdict.reason}`);
  eq(classifyDocument(file("scan.pdf", "application/pdf", MAX_LOCAL_DOC_BYTES)).ok, true);
});

/* ------------------------------------------------------- privacy of the wire */

test("the timeline message names no file and no path", () => {
  for (const kind of ["pdf", "image", "text"]) {
    const message = documentOpenedMessage(kind);
    if (/\.(pdf|png|csv|xlsx)/i.test(message)) throw new Error(`message leaks an extension: ${message}`);
    if (message.length > 240) throw new Error("message exceeds the 240-char telemetry limit");
    if (!/0 bytes uploaded/.test(message)) throw new Error("message should state the upload count");
  }
});

test("telemetry detail is flat scalars only", () => {
  const detail = documentOpenedDetail("pdf", 481_222);
  eq(Object.keys(detail).sort(), ["bytes", "kind"]);
  for (const value of Object.values(detail)) {
    if (!["string", "number"].includes(typeof value)) throw new Error("non-scalar detail would fail zod");
  }
  eq(detail.bytes, 481_222);
});

/* ----------------------------------------------------------------- helpers */

test("formatBytes reads like a person wrote it", () => {
  eq(formatBytes(0), "0 B");
  eq(formatBytes(913), "913 B");
  eq(formatBytes(2048), "2.0 KB");
  eq(formatBytes(40 * 1024), "40 KB");
  eq(formatBytes(3.4 * 1024 * 1024), "3.4 MB");
});

test("a long name keeps its extension visible", () => {
  const trimmed = trimForDisplay("2026-q4-confidential-compensation-review-final-v3.pdf", 30);
  eq(trimmed.length, 30);
  if (!trimmed.endsWith(".pdf")) throw new Error(`extension lost: ${trimmed}`);
  if (!trimmed.includes("…")) throw new Error("no ellipsis");
  eq(trimForDisplay("short.txt"), "short.txt");
});

test("text is clamped so a giant log cannot wedge the render", () => {
  const clamped = clampText("a".repeat(MAX_TEXT_CHARS + 10));
  eq(clamped.text.length, MAX_TEXT_CHARS);
  eq(clamped.truncated, true);
  eq(clampText("hello").truncated, false);
});

test("extension parsing survives dotted paths and odd names", () => {
  eq(extensionOf("payroll.Q4.csv"), "csv");
  eq(extensionOf("no-extension"), "");
  eq(extensionOf("  spaced.pdf  "), "pdf");
});

console.log(
  failures.length === 0
    ? `\n\x1b[32m${passed}/${passed} document checks passed\x1b[0m\n`
    : `\n\x1b[31m${failures.length} failed\x1b[0m: ${failures.join(", ")}\n`,
);

process.exit(failures.length === 0 ? 0 : 1);
