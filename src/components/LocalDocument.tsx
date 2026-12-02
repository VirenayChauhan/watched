"use client";

import type { LocalDocKind } from "@/lib/local-doc";

/**
 * Renders a file the user opened from their own disk.
 *
 * Everything here comes from a `blob:` URL or from text already read in the
 * tab, so the content has no way to leave the device. It sits inside
 * `.guard-surface`, which is what blurs when a second face appears.
 */
export function LocalDocument({
  name,
  kind,
  url,
  text,
  truncated,
}: {
  name: string;
  kind: LocalDocKind;
  url: string;
  text: string | null;
  truncated: boolean;
}) {
  if (kind === "pdf") {
    return (
      <div className="local-doc local-doc-pdf">
        <object className="local-doc-object" data={url} type="application/pdf" aria-label={`${name}, PDF, rendered locally`}>
          <div className="local-doc-fallback">
            <strong>This browser will not preview PDFs in a frame.</strong>
            <span>
              Chrome, Edge and Firefox do. The file is still local — nothing was uploaded.
            </span>
          </div>
        </object>
        <p className="local-doc-note">
          PDF rendered by your browser from a local blob · nothing uploaded · this surface still blurs
        </p>
      </div>
    );
  }

  if (kind === "image") {
    return (
      <div className="local-doc local-doc-image-frame">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="local-doc-image" src={url} alt={`${name}, opened locally`} />
        <p className="local-doc-note">Image decoded in this tab from a local blob · 0 bytes uploaded</p>
      </div>
    );
  }

  return (
    <div className="local-doc local-doc-text-frame">
      <pre className="local-doc-text">{text ?? ""}</pre>
      <p className="local-doc-note">
        {truncated
          ? "Text truncated to the first 200,000 characters for the render · read locally, never uploaded"
          : "Text read in this tab · never uploaded"}
      </p>
    </div>
  );
}
