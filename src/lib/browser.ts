/**
 * Browser affordances that have to survive being embedded.
 *
 * The app is routinely shown inside a preview iframe (sandboxed, no
 * `allow-popups`, no `allow-downloads`) and on phones. In that context
 * `target="_blank"` silently does nothing, `navigator.clipboard` rejects, and a
 * `download` click is dropped — buttons that "don't work". Every helper here has
 * a fallback that still produces a visible result, and reports what happened so
 * the UI can say it out loud.
 */

export type OpenResult = "tab" | "same-tab";

/** Opens a new tab, falling back to navigating in place when popups are blocked. */
export function openInNewTab(url: string): OpenResult {
  if (typeof window === "undefined") return "same-tab";
  try {
    // No "noopener" feature string here: per spec window.open() returns null when
    // it is present, which is indistinguishable from a blocked popup. Sever the
    // opener afterwards instead.
    const opened = window.open(url, "_blank");
    if (opened) {
      try {
        opened.opener = null;
      } catch {
        /* cross-origin proxy: nothing to sever */
      }
      return "tab";
    }
  } catch {
    /* popup blocked or sandboxed iframe — fall through */
  }
  window.location.assign(url);
  return "same-tab";
}

/** Clipboard API where it exists, a hidden textarea where it does not. */
export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* permissions policy, insecure context, or no user gesture */
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "0";
    area.style.opacity = "0";
    area.style.pointerEvents = "none";
    document.body.appendChild(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

export type DownloadResult = "saved" | "opened" | "failed";

/**
 * Downloads an export without relying on the anchor's `download` attribute
 * being honoured (it is dropped in a sandboxed iframe). Fetches first, then
 * saves the blob; if anything fails, opens the URL so the data is still seen.
 */
export async function downloadFromHref(url: string, suggestedName: string): Promise<DownloadResult> {
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return "failed";
    const blob = await response.blob();
    const disposition = response.headers.get("content-disposition") ?? "";
    const named = /filename="?([^";]+)"?/.exec(disposition)?.[1]?.trim();
    const filename = named || suggestedName;

    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
    return "saved";
  } catch {
    return openInNewTab(url) === "tab" ? "opened" : "failed";
  }
}

/** True when the page is rendered inside some other page (preview panes, docs). */
export function isEmbedded(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}
