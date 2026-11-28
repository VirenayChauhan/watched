import type { DemoDocument } from "@/lib/documents";

/** The sensitive thing on screen. Rendered inside .guard-surface, which blurs. */
export function DocumentView({ doc }: { doc: DemoDocument }) {
  return (
    <article className="doc">
      <header className="doc-head">
        <div>
          <h2>{doc.title}</h2>
          <div className="doc-sub">{doc.subtitle}</div>
        </div>
        <span className="doc-classification">{doc.classification}</span>
      </header>

      <div className="doc-fields">
        {doc.fields.map((field) => (
          <div key={field.label} className="doc-field">
            <div className="l">{field.label}</div>
            <div className="v">{field.value}</div>
          </div>
        ))}
      </div>

      <div className="doc-lines">
        {doc.lines.map((line) => (
          <div key={line.label} className="doc-line" data-emphasis={line.emphasis ?? false}>
            <span>{line.label}</span>
            <span className="v">{line.value}</span>
          </div>
        ))}
      </div>

      <div className="doc-notes">
        {doc.notes.map((note) => (
          <p key={note} className="doc-note">
            {note}
          </p>
        ))}
      </div>

      <footer className="doc-foot">
        <span>CANARY {doc.canary}</span>
        <span>RENDERED LOCALLY · {new Date(doc.generatedAt).toISOString().slice(0, 19)}Z</span>
        <span>SYNTHETIC DATA</span>
      </footer>
    </article>
  );
}
