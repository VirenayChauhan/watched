"use client";

import { useEffect, useState } from "react";
import { Lock, User, Users } from "@/components/icons";

type Frame = { faces: number; shielded: boolean; label: string };

// A three-beat loop that mirrors the real console: you, then someone walks up,
// then the shield drops and the room calms down again.
const SEQUENCE: Frame[] = [
  { faces: 1, shielded: false, label: "1 face · you" },
  { faces: 2, shielded: false, label: "2 faces · shoulder-surfer" },
  { faces: 2, shielded: true, label: "shield engaged" },
  { faces: 1, shielded: true, label: "releasing in 2.2s" },
];

const DURATIONS = [2600, 900, 3000, 1800];

export function HeroDemo() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setIndex(2);
      return;
    }
    const timer = setTimeout(
      () => setIndex((current) => (current + 1) % SEQUENCE.length),
      DURATIONS[index],
    );
    return () => clearTimeout(timer);
  }, [index]);

  const frame = SEQUENCE[index];

  return (
    <div className="hero-visual">
      <div className="demo-card">
        <div className="demo-card-top">
          <div className="row" style={{ gap: 8 }}>
            <span className="brand-mark" style={{ width: 22, height: 22, borderRadius: 7 }}>
              <Lock style={{ width: 12, height: 12 }} />
            </span>
            <span className="mono" style={{ fontSize: 11, letterSpacing: "0.12em" }}>
              PAYROLL · Q4
            </span>
          </div>
          <span
            className={`pill ${frame.shielded ? "pill-safe" : frame.faces > 1 ? "pill-warn" : "pill-blue"}`}
            style={{ fontSize: 10 }}
          >
            <span className="dot live" />
            {frame.shielded ? "shielded" : frame.faces > 1 ? "faces: 2" : "clear"}
          </span>
        </div>

        <div className="demo-doc" data-shielded={frame.shielded}>
          <div className="demo-doc-header">
            <div>
              <div
                className="mono"
                style={{ fontSize: 9.5, letterSpacing: "0.16em", color: "var(--red)" }}
              >
                CONFIDENTIAL · HR ONLY
              </div>
              <div style={{ fontSize: 15, marginTop: 5, fontWeight: 550 }}>
                Payroll statement — Q4
              </div>
            </div>
            <div className="mono" style={{ fontSize: 9, color: "var(--muted)" }}>
              WC-8F2A-4471
            </div>
          </div>

          <div className="demo-amount">$21,480</div>
          <div className="mono" style={{ fontSize: 10, color: "var(--muted)" }}>
            net deposit · period 11/01–11/30
          </div>

          <div style={{ marginTop: 18 }}>
            <div className="demo-line" style={{ width: "82%" }} />
            <div className="demo-line" style={{ width: "64%" }} />
            <div className="demo-line accent" style={{ width: "46%" }} />
            <div className="demo-line" style={{ width: "71%" }} />
          </div>

          <div className="demo-shield-tag">
            <span>
              <Lock style={{ width: 13, height: 13 }} />
              blurred on device
            </span>
          </div>
        </div>

        <div className="demo-faces">
          <div className="face-stack" aria-hidden>
            {[0, 1, 2, 3].map((slot) => (
              <span
                key={slot}
                className="face-chip"
                data-on={slot < frame.faces}
                data-intruder={slot >= 1 && slot < frame.faces}
              >
                {slot === 0 ? (
                  <User style={{ width: 13, height: 13 }} />
                ) : (
                  <Users style={{ width: 13, height: 13 }} />
                )}
              </span>
            ))}
          </div>
          <span className="mono" style={{ fontSize: 10.5, letterSpacing: "0.06em" }}>
            {frame.label}
          </span>
        </div>
      </div>

      <div
        className="mono"
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginTop: 12,
          fontSize: 10,
          letterSpacing: "0.14em",
          textTransform: "uppercase",
          color: "var(--muted)",
        }}
      >
        <span>detection → blur: 96ms</span>
        <span>uploaded: 0 frames</span>
      </div>
    </div>
  );
}
