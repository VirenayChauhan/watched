"use client";

import { useState } from "react";
import { Download } from "@/components/icons";
import { downloadFromHref, isEmbedded } from "@/lib/browser";

/**
 * Report exports. A plain `<a download>` looks correct and does nothing inside a
 * sandboxed preview iframe, so these fetch the file first, save it, and say what
 * happened either way.
 */
export function ReportExport({ code, block = false }: { code: string; block?: boolean }) {
  const [busy, setBusy] = useState<"json" | "csv" | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [tone, setTone] = useState<"safe" | "warn" | "danger">("safe");

  async function grab(format: "json" | "csv") {
    setBusy(format);
    setStatus(`preparing ${format}…`);
    const result = await downloadFromHref(
      `/api/sessions/${code}/export?format=${format}`,
      `watched-${code}.${format}`,
    );
    setBusy(null);

    if (result === "saved") {
      setTone("safe");
      setStatus(
        isEmbedded()
          ? `saved ${format} — if nothing appeared, this preview blocks downloads. Open the page in its own tab.`
          : `saved ${format} for ${code}`,
      );
    } else if (result === "opened") {
      setTone("warn");
      setStatus(`opened ${format} in a tab — use your browser's save command`);
    } else {
      setTone("danger");
      setStatus(`could not fetch ${format} — the session may have expired (memory store)`);
    }
  }

  return (
    <div className={block ? "stack" : "row wrap"} style={{ gap: 8 }}>
      <div className="row wrap" style={{ gap: 8 }}>
        {(["json", "csv"] as const).map((format) => (
          <button
            key={format}
            className={`btn${block ? " btn-block" : ""}`}
            type="button"
            onClick={() => void grab(format)}
            disabled={busy !== null}
            aria-busy={busy === format}
          >
            <Download style={{ width: 14, height: 14 }} />
            {busy === format ? `${format}…` : block ? `download ${format}` : format.toUpperCase()}
          </button>
        ))}
      </div>
      {status ? (
        <p
          role="status"
          className="muted"
          style={{
            fontSize: 11,
            margin: 0,
            color: tone === "danger" ? "var(--red)" : tone === "warn" ? "var(--amber)" : "var(--accent)",
          }}
        >
          {status}
        </p>
      ) : null}
    </div>
  );
}
