"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight } from "@/components/icons";

export function RoomJoinForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const normalized = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (normalized.length < 4) {
      setError("Codes are six characters, like 7KQ4ZM.");
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const response = await fetch(`/api/sessions/${normalized}`);
      if (response.status === 404) {
        setError("No session with that code. Check the guard console — codes expire with the process.");
        setChecking(false);
        return;
      }
      router.push(`/room/${normalized}`);
    } catch {
      setError("Could not reach the server. Try again.");
      setChecking(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 12 }}>
      <label className="eyebrow" htmlFor="room-code">
        pairing code
      </label>
      <div className="row" style={{ gap: 10 }}>
        <input
          id="room-code"
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          placeholder="7KQ4ZM"
          maxLength={12}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          style={{
            flex: 1,
            background: "rgba(0,0,0,0.4)",
            border: "1px solid var(--line-strong)",
            borderRadius: 11,
            padding: "13px 16px",
            color: "var(--ink)",
            fontFamily: "var(--font-mono)",
            fontSize: 20,
            letterSpacing: "0.24em",
            outline: "none",
          }}
        />
        <button className="btn btn-primary" type="submit" disabled={checking}>
          {checking ? "checking…" : "open monitor"}
          <ArrowRight style={{ width: 15, height: 15 }} />
        </button>
      </div>
      {error ? (
        <p style={{ color: "var(--red)", fontSize: 12.5, margin: 0 }} role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
