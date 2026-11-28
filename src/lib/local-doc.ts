/**
 * Opening a real document in the guard console.
 *
 * The demo used to be stuck with two synthetic documents. This lets someone
 * drop their own PDF / image / text file onto the guarded surface, so the
 * thing that blurs is their file — which is the only way to believe it.
 *
 * The privacy rule is the hard part, and it is enforced here rather than in a
 * comment: the file is turned into a `blob:` URL inside the tab. There is no
 * upload route to call, and the audit trail records that *a* document was
 * opened — never its name, never a byte of it. `documentOpenedMessage()` and
 * `documentOpenedDetail()` are the only two things that cross the wire, and
 * they take a kind and a size, so a filename cannot leak by accident.
 */

export type LocalDocKind = "pdf" | "image" | "text";

export interface LocalDocCandidate {
  name: string;
  type: string;
  size: number;
}

export interface LocalDocMeta {
  name: string;
  size: number;
  kind: LocalDocKind;
}

export type LocalDocVerdict =
  | { ok: true; kind: LocalDocKind; extension: string }
  | { ok: false; reason: string };

/** Past this, decoding in a tab starts to hurt; the shield should stay responsive. */
export const MAX_LOCAL_DOC_BYTES = 40 * 1024 * 1024;

/** Cap on text kept in the DOM, so a 30 MB log file cannot wedge the render. */
export const MAX_TEXT_CHARS = 200_000;

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif", "avif", "bmp", "svg"]);
const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "csv",
  "tsv",
  "json",
  "log",
  "yml",
  "yaml",
  "xml",
  "ini",
]);
const OFFICE_EXTENSIONS = new Set([
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "pages",
  "numbers",
  "key",
  "odt",
  "ods",
  "odp",
  "rtf",
]);

export function extensionOf(name: string): string {
  const match = /\.([A-Za-z0-9]{1,8})$/.exec(name.trim());
  return match ? match[1].toLowerCase() : "";
}

/** Decide how to render a file, or explain why we will not. */
export function classifyDocument(candidate: LocalDocCandidate): LocalDocVerdict {
  const extension = extensionOf(candidate.name);
  const type = candidate.type.toLowerCase();

  if (!Number.isFinite(candidate.size) || candidate.size <= 0) {
    return { ok: false, reason: "That file is empty, so there is nothing to guard." };
  }
  if (candidate.size > MAX_LOCAL_DOC_BYTES) {
    return {
      ok: false,
      reason: `Too big to render in a tab (${formatBytes(candidate.size)}). Keep it under ${formatBytes(
        MAX_LOCAL_DOC_BYTES,
      )}.`,
    };
  }

  if (extension === "pdf" || type === "application/pdf") {
    return { ok: true, kind: "pdf", extension: "pdf" };
  }
  if (IMAGE_EXTENSIONS.has(extension) || type.startsWith("image/")) {
    return { ok: true, kind: "image", extension: extension || type.slice("image/".length) };
  }
  if (TEXT_EXTENSIONS.has(extension) || type.startsWith("text/") || type === "application/json") {
    return { ok: true, kind: "text", extension: extension || "txt" };
  }
  if (OFFICE_EXTENSIONS.has(extension)) {
    return {
      ok: false,
      reason:
        "Word/Excel/PowerPoint files cannot be rendered in a tab without an upload. Export a PDF, or save the text as .txt.",
    };
  }
  return {
    ok: false,
    reason: `No local preview for ${extension ? `.${extension}` : "that file"}. Try a PDF, an image, or a text file.`,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Middle ellipsis — file extensions survive, which is what tells you what it is. */
export function trimForDisplay(name: string, max = 38): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const head = Math.ceil((max - 1) / 2);
  const tail = Math.floor((max - 1) / 2);
  return `${clean.slice(0, head)}…${clean.slice(clean.length - tail)}`;
}

export function clampText(text: string, max = MAX_TEXT_CHARS): { text: string; truncated: boolean } {
  if (text.length <= max) return { text, truncated: false };
  return { text: text.slice(0, max), truncated: true };
}

/**
 * The timeline line. Deliberately built from the *kind*, not the name: a
 * filename can itself be the secret ("layoffs-2027.xlsx"), so it never leaves
 * the tab.
 */
export function documentOpenedMessage(kind: LocalDocKind): string {
  const noun = kind === "pdf" ? "PDF" : kind === "image" ? "image" : "text file";
  return `Local ${noun} opened on the guarded screen — rendered in this tab, 0 bytes uploaded`;
}

/** Flat scalars only: the wire format rejects nested objects, by design. */
export function documentOpenedDetail(kind: LocalDocKind, bytes: number): Record<string, string | number> {
  return { kind, bytes };
}

export const DOCUMENT_ACCEPT =
  ".pdf,image/*,.txt,.md,.markdown,.csv,.tsv,.json,.log,.yml,.yaml,.xml,.ini";
