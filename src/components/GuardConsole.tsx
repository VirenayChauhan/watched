"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DocumentView } from "@/components/DocumentView";
import { Timeline } from "@/components/Timeline";
import {
  Camera,
  CameraOff,
  Check,
  Clock,
  Copy,
  Eye,
  Fingerprint,
  Lock,
  Play,
  Refresh,
  Server,
  ShieldCheck,
  Stop,
  Terminal,
  User,
  Users,
} from "@/components/icons";
import { useFaceDetector } from "@/hooks/useFaceDetector";
import { useGuardSession } from "@/hooks/useGuardSession";
import { buildDocument, type DemoDocument } from "@/lib/documents";
import { initialMachine, stepShield, type MachineState } from "@/lib/shieldMachine";
import { formatClock, formatDuration } from "@/lib/stats";
import { resolvePolicy, type Sensitivity, type SessionSettings } from "@/lib/types";

type DocKind = "payroll" | "medical";

interface Toast {
  id: number;
  text: string;
  tone?: "warn" | "danger";
}

const AUTO_SCRIPT = [
  { faces: 1, ms: 3200 },
  { faces: 2, ms: 5200 },
  { faces: 1, ms: 3600 },
  { faces: 0, ms: 2600 },
];

export function GuardConsole() {
  const telemetry = useGuardSession();
  const { emit, session, connection, payloads, uploadedBytes, updateSettings } = telemetry;

  const [docKind, setDocKind] = useState<DocKind>("payroll");
  const [doc, setDoc] = useState<DemoDocument | null>(null);
  const [simulate, setSimulate] = useState<number | null>(null);
  const [autoDemo, setAutoDemo] = useState(false);
  const [shield, setShield] = useState<"clear" | "shielded">("clear");
  const [holdLeft, setHoldLeft] = useState(0);
  const holdLeftRef = useRef(0);
  holdLeftRef.current = holdLeft;
  const [lastResponseMs, setLastResponseMs] = useState<number | null>(null);
  const [peeking, setPeeking] = useState(false);
  const [forcedUntil, setForcedUntil] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [copied, setCopied] = useState(false);
  const [ended, setEnded] = useState(false);

  const toast = useCallback((text: string, tone?: "warn" | "danger") => {
    const id = Date.now() + Math.random();
    setToasts((previous) => [...previous.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((previous) => previous.filter((item) => item.id !== id));
    }, 4600);
  }, []);

  /* ---------------------------------------------------------------- telemetry */

  const shieldRef = useRef<"clear" | "shielded">("clear");
  const knownFacesRef = useRef(0);
  const pendingFacesRef = useRef(0);
  const facesTimerRef = useRef<number | null>(null);
  const lastFrameAtRef = useRef(0);
  const facesRef = useRef(0);

  const evaluateRef = useRef<(() => void) | null>(null);

  const handleFaces = useCallback(
    (count: number, _at: number, capturedAt: number) => {
      // Keep the capture timestamp so the shield can report capture → blur.
      lastFrameAtRef.current = capturedAt;
      facesRef.current = count;
      // Evaluate the policy on the frame that changed, not on the next tick.
      evaluateRef.current?.();
      if (count === pendingFacesRef.current) return;
      pendingFacesRef.current = count;
      if (facesTimerRef.current) window.clearTimeout(facesTimerRef.current);
      // Debounce: a head turning out of frame shouldn't write two log lines.
      facesTimerRef.current = window.setTimeout(() => {
        const previous = knownFacesRef.current;
        const next = pendingFacesRef.current;
        if (next === previous) return;
        knownFacesRef.current = next;
        emit({
          kind: "faces_seen",
          faceCount: next,
          shield: shieldRef.current,
          message:
            next === 0
              ? "No faces in frame — nobody is watching this screen"
              : `${next} face${next === 1 ? "" : "s"} in frame`,
          detail: { previous },
        });
      }, 450);
    },
    [emit],
  );

  const detector = useFaceDetector({ simulate, onFaces: handleFaces });
  // While the camera drives the count, mirror its state; simulation writes its own.
  if (simulate === null) facesRef.current = detector.faces;

  /* ------------------------------------------------------------------- policy */

  const settings: SessionSettings = session?.settings ?? {
    sensitivity: "balanced",
    holdMs: 2200,
  };
  const policy = useMemo(() => resolvePolicy(settings), [settings.sensitivity, settings.holdMs]);
  const policyRef = useRef(policy);
  policyRef.current = policy;

  const machineRef = useRef<MachineState>(initialMachine);
  const engagedAtRef = useRef<number | null>(null);
  const panicUntilRef = useRef(0);
  const peekUntilRef = useRef(0);

  const applyDom = useCallback((on: boolean) => {
    // The actual protection: one attribute, one CSS rule. No React in the path.
    document.documentElement.dataset.shield = on ? "on" : "off";
  }, []);

  const setShieldState = useCallback(
    (next: "clear" | "shielded") => {
      shieldRef.current = next;
      setShield(next);
      if (next === "shielded") applyDom(true);
    },
    [applyDom],
  );

  useEffect(() => {
    const evaluate = () => {
      const now = performance.now();
      const wall = Date.now();

      if (peekUntilRef.current > 0 && wall > peekUntilRef.current) {
        peekUntilRef.current = 0;
        setPeeking(false);
        if (machineRef.current.shield === "shielded") applyDom(true);
      }

      const step = stepShield(machineRef.current, facesRef.current, now, policyRef.current);
      let state = step.state;
      let transition = step.transition;

      // The remote kill switch pins the shield down for a few seconds no matter
      // what the room is doing.
      if (transition === "release" && wall < panicUntilRef.current) {
        transition = null;
        // Keep re-arming the calm timer on the *performance* clock, or the
        // release math would compare two different time bases.
        state = { shield: "shielded", calmSince: now };
      }
      machineRef.current = state;

      if (transition === "engage") {
        const responseMs = lastFrameAtRef.current
          ? Math.max(0, Math.round(performance.now() - lastFrameAtRef.current))
          : 0;
        setLastResponseMs(responseMs);
        engagedAtRef.current = Date.now();
        setShieldState("shielded");
        emit({
          kind: "shield_engaged",
          faceCount: facesRef.current,
          shield: "shielded",
          message: `${facesRef.current} face${
            facesRef.current === 1 ? "" : "s"
          } in frame — blurred in ${responseMs}ms`,
          detail: {
            responseMs,
            triggerAt: policyRef.current.triggerAt,
            policy: policyRef.current.sensitivity,
          },
        });
      } else if (transition === "release") {
        const shieldedForMs = engagedAtRef.current ? Date.now() - engagedAtRef.current : 0;
        engagedAtRef.current = null;
        shieldRef.current = "clear";
        setShield("clear");
        applyDom(false);
        emit({
          kind: "shield_released",
          faceCount: facesRef.current,
          shield: "clear",
          message: `Room calm for ${formatDuration(policyRef.current.holdMs)} — document visible again`,
          detail: { shieldedForMs },
        });
      } else if (state.calmSince !== null) {
        setHoldLeft(Math.max(0, Math.ceil(policyRef.current.holdMs - (now - state.calmSince))));
      } else if (holdLeftRef.current !== 0) {
        holdLeftRef.current = 0;
        setHoldLeft(0);
      }
    };

    evaluateRef.current = evaluate;
    evaluate();
    const id = window.setInterval(evaluate, 120);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyDom, emit, setShieldState]);

  // Keep the DOM attribute honest whenever the shield or the peek changes.
  useEffect(() => {
    applyDom(shield === "shielded" && !peeking);
  }, [applyDom, shield, peeking]);

  /* -------------------------------------------------------------- camera boot */

  useEffect(() => {
    void detector.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (detector.status === "error" && detector.inIframe && simulate === null) {
      setSimulate(2);
      toast(
        "Camera is blocked inside this preview frame, so the guard switched to simulation. Open the page in a new tab for the real detector.",
        "warn",
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detector.status, detector.inIframe]);

  /* ------------------------------------------------------------ remote panic */

  const seenPanicRef = useRef(0);
  useEffect(() => {
    const seq = session?.panicSeq ?? 0;
    if (seq <= seenPanicRef.current) return;
    seenPanicRef.current = seq;
    panicUntilRef.current = Date.now() + 9000;
    machineRef.current = { shield: "shielded", calmSince: null };
    setShieldState("shielded");
    setForcedUntil(Date.now() + 9000);
    toast("Remote kill switch pressed from the monitor. Shield pinned for 9s.", "danger");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.panicSeq]);

  /* ------------------------------------------------------------- document fetch */

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/documents?kind=${docKind}&seed=${docKind}-stage-7`)
      .then((response) => response.json())
      .then((data: { document: DemoDocument }) => {
        if (!cancelled) setDoc(data.document);
      })
      .catch(() => {
        if (!cancelled) setDoc(buildDocument(docKind, `${docKind}-stage-7`));
      });
    return () => {
      cancelled = true;
    };
  }, [docKind]);

  /* --------------------------------------------------------------- auto demo */

  useEffect(() => {
    if (!autoDemo) return;
    let index = 0;
    let timer = 0;

    const run = () => {
      const step = AUTO_SCRIPT[index];
      setSimulate(step.faces);
      timer = window.setTimeout(() => {
        index = (index + 1) % AUTO_SCRIPT.length;
        run();
      }, step.ms);
    };
    run();
    return () => window.clearTimeout(timer);
  }, [autoDemo]);

  /* ------------------------------------------------------------------ actions */

  const handlePeek = useCallback(() => {
    if (shieldRef.current !== "shielded") {
      toast("Nothing to override — the shield is already clear.");
      return;
    }
    peekUntilRef.current = Date.now() + 5000;
    setPeeking(true);
    applyDom(false);
    emit({
      kind: "manual_peek",
      faceCount: facesRef.current,
      shield: "shielded",
      message: "Operator overrode the shield for 5s",
      detail: { durationMs: 5000, faces: facesRef.current },
    });
    toast("Shield overridden for 5 seconds. Logged as an incident.", "danger");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyDom, emit, toast]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /input|textarea|select/i.test(target.tagName)) return;
      if (["0", "1", "2", "3", "4"].includes(event.key)) {
        event.preventDefault();
        setAutoDemo(false);
        setSimulate(Number(event.key));
      }
      if (event.key.toLowerCase() === "p") handlePeek();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handlePeek]);

  const useCamera = useCallback(() => {
    setAutoDemo(false);
    setSimulate(null);
    void detector.restart();
  }, [detector]);

  const setSensitivity = useCallback(
    (sensitivity: Sensitivity) => {
      void updateSettings({ sensitivity });
    },
    [updateSettings],
  );

  const copyMonitorLink = useCallback(async () => {
    if (!telemetry.code) return;
    const url = `${window.location.origin}/room/${telemetry.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast("Clipboard is blocked here — copy the code instead.");
    }
  }, [telemetry.code, toast]);

  const closeSession = useCallback(async () => {
    setEnded(true);
    await telemetry.endSession();
    toast("Session closed. The audit trail stays available at the report link.", "warn");
  }, [telemetry, toast]);

  const forceActive = forcedUntil > Date.now();
  const cameraLive = detector.status === "running" && simulate === null;
  const monitoring = simulate !== null ? "simulation" : cameraLive ? "camera" : "blind";

  return (
    <div className="guard-shell">
      <div className="guard-topbar">
        <div className="row wrap" style={{ gap: 14 }}>
          <Link href="/" className="brand">
            <span className="brand-mark">
              <ShieldCheck />
            </span>
            Watched
          </Link>
          <span className="pill">
            <Lock style={{ width: 12, height: 12 }} />
            session
            <b className="mono" style={{ letterSpacing: "0.16em", color: "var(--ink)" }}>
              {telemetry.code ?? "······"}
            </b>
          </span>
          <span className={`pill ${connection === "live" ? "pill-safe" : "pill-warn"}`}>
            <span className="dot live" />
            {connection === "live" ? "stream live" : connection === "offline" ? "reconnecting" : "connecting"}
          </span>
          <span
            className={`pill ${
              monitoring === "camera" ? "pill-safe" : monitoring === "simulation" ? "pill-blue" : "pill-danger"
            }`}
          >
            {monitoring === "camera" ? <Camera style={{ width: 12, height: 12 }} /> : null}
            {monitoring === "simulation" ? <Play style={{ width: 12, height: 12 }} /> : null}
            {monitoring === "blind" ? <CameraOff style={{ width: 12, height: 12 }} /> : null}
            {monitoring === "blind" ? "no eyes" : monitoring}
          </span>
        </div>

        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn btn-sm btn-ghost" onClick={copyMonitorLink} type="button">
            {copied ? <Check style={{ width: 14, height: 14 }} /> : <Copy style={{ width: 14, height: 14 }} />}
            {copied ? "copied" : "monitor link"}
          </button>
          {telemetry.code ? (
            <Link className="btn btn-sm" href={`/room/${telemetry.code}`} target="_blank">
              <Eye style={{ width: 14, height: 14 }} />
              Live monitor
            </Link>
          ) : null}
          {telemetry.code ? (
            <Link className="btn btn-sm btn-ghost" href={`/report/${telemetry.code}`} target="_blank">
              <Server style={{ width: 14, height: 14 }} />
              Report
            </Link>
          ) : null}
          <button
            className="btn btn-sm btn-danger"
            onClick={closeSession}
            disabled={ended || !telemetry.code}
            type="button"
          >
            <Stop style={{ width: 13, height: 13 }} />
            {ended ? "closed" : "close session"}
          </button>
        </div>
      </div>

      <div className="guard-main">
        <div className="doc-stage">
          <div className="doc-frame">
            <div className="doc-chrome">
              <span className="doc-chrome-dots">
                <i />
                <i />
                <i />
              </span>
              <span className="doc-urlbar">
                {docKind === "payroll"
                  ? "hr.northwind-labs.com/payroll/q4-statement"
                  : "portal.riverside-health.org/patients/jvale/intake"}
              </span>
              <span className="row" style={{ gap: 6 }}>
                <Lock style={{ width: 11, height: 11 }} />
                local render
              </span>
            </div>

            <div className="guard-surface">
              {doc ? <DocumentView doc={doc} /> : <div className="timeline-empty">Loading document…</div>}
            </div>

            <div className="shield-veil" aria-hidden={shield !== "shielded"}>
              <div className="shield-card">
                <div className="shield-ring">
                  <Lock />
                </div>
                <h2>Screen shielded</h2>
                <p>
                  {detector.faces > 1
                    ? `${detector.faces} faces in frame — someone is reading over your shoulder.`
                    : detector.faces === 1
                      ? "A face matched the trigger threshold for this policy."
                      : forcedUntil > Date.now()
                        ? "Remote kill switch active. Shield held until the timer runs out."
                        : "The room is calm. The shield lifts after the hold window."}
                </p>
                <div className="shield-meta">
                  <div>
                    <div className="v">{detector.faces}</div>
                    <div className="l">faces</div>
                  </div>
                  <div>
                    <div className="v">{lastResponseMs !== null ? `${lastResponseMs}ms` : "—"}</div>
                    <div className="l">detect → blur</div>
                  </div>
                  <div>
                    <div className="v">{holdLeft > 0 ? `${(holdLeft / 1000).toFixed(1)}s` : "held"}</div>
                    <div className="l">release in</div>
                  </div>
                </div>
                <div className="row" style={{ justifyContent: "center", gap: 8 }}>
                  <button className="btn btn-sm btn-danger" onClick={handlePeek} type="button">
                    <Eye style={{ width: 13, height: 13 }} />
                    override 5s
                  </button>
                  <span className="mono muted" style={{ fontSize: 10 }}>
                    blurred locally · 0 px uploaded
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="row wrap" style={{ marginTop: 12, justifyContent: "space-between", gap: 10 }}>
            <div className="seg" role="tablist" aria-label="Document">
              <button
                className="seg-btn"
                data-active={docKind === "payroll"}
                onClick={() => setDocKind("payroll")}
                type="button"
              >
                payroll
              </button>
              <button
                className="seg-btn"
                data-active={docKind === "medical"}
                onClick={() => setDocKind("medical")}
                type="button"
              >
                medical
              </button>
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              <span className="mono muted" style={{ fontSize: 10.5, letterSpacing: "0.1em" }}>
                canary {doc?.canary ?? "—"}
              </span>
              {peeking ? (
                <span className="pill pill-danger">
                  <span className="dot live" />
                  overridden · recording incident
                </span>
              ) : null}
              {forceActive ? <span className="pill pill-danger">remote kill switch</span> : null}
            </div>
          </div>
        </div>

        <aside className="side">
          {/* ------------------------------------------------------- camera card */}
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">
                <Fingerprint style={{ width: 13, height: 13 }} />
                room sensor
              </span>
              <span className="pill" style={{ fontSize: 9.5 }}>
                {detector.status === "running" ? `~${detector.fps || 0} fps` : detector.status}
              </span>
            </div>
            <div className="panel-body stack" style={{ gap: 12 }}>
              <div className="camera-wrap">
                <video ref={detector.videoRef} playsInline muted />
                <canvas ref={detector.overlayRef} />
                <span className="camera-badge">
                  <span
                    className={`pill ${simulate !== null ? "pill-blue" : cameraLive ? "pill-safe" : "pill-warn"}`}
                    style={{ fontSize: 9 }}
                  >
                    <span className="dot live" />
                    {simulate !== null ? "simulated" : cameraLive ? "live" : detector.status === "error" ? "blocked" : "starting"}
                  </span>
                </span>
                {!cameraLive && simulate === null ? (
                  <div className="camera-off">
                    <CameraOff style={{ width: 22, height: 22 }} />
                    <span style={{ maxWidth: 220 }}>
                      {detector.error ?? "Waking the detector…"}
                    </span>
                    {detector.status === "error" ? (
                      <button className="btn btn-sm" onClick={useCamera} type="button">
                        <Refresh style={{ width: 13, height: 13 }} />
                        retry camera
                      </button>
                    ) : null}
                  </div>
                ) : null}
                <span className="camera-fps">
                  {simulate !== null ? "sim" : `${detector.fps || 0} fps`} · BlazeFace
                </span>
              </div>

              <div className="spread">
                <div className="face-dots">
                  {[0, 1, 2, 3].map((slot) => (
                    <span
                      key={slot}
                      className="slot"
                      data-on={slot < detector.faces}
                      data-intruder={slot >= 1 && slot < detector.faces}
                    >
                      {slot === 0 ? (
                        <User style={{ width: 14, height: 14 }} />
                      ) : (
                        <Users style={{ width: 14, height: 14 }} />
                      )}
                    </span>
                  ))}
                </div>
                <span
                  className="mono"
                  style={{
                    fontSize: 20,
                    color: detector.faces >= policy.triggerAt ? "var(--amber)" : "var(--ink)",
                  }}
                >
                  {detector.faces}
                </span>
              </div>

              <div className="row" style={{ gap: 6 }}>
                <button
                  className="btn btn-sm"
                  onClick={useCamera}
                  type="button"
                >
                  <Camera style={{ width: 13, height: 13 }} />
                  camera
                </button>
                <div className="seg grow" style={{ justifyContent: "space-between" }}>
                  {[0, 1, 2, 3].map((count) => (
                    <button
                      key={count}
                      className="seg-btn"
                      data-active={simulate === count}
                      onClick={() => {
                        setAutoDemo(false);
                        setSimulate(count);
                      }}
                      type="button"
                      title={`Simulate ${count} faces`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>

              <div className="toggle-row">
                <span>
                  Demo script <span className="muted">(1 → 2 → 1 faces)</span>
                </span>
                <button
                  className="switch"
                  data-on={autoDemo}
                  onClick={() => setAutoDemo((value) => !value)}
                  aria-pressed={autoDemo}
                  aria-label="Toggle demo script"
                  type="button"
                />
              </div>
              <p className="muted" style={{ fontSize: 11, margin: 0 }}>
                Keys <b className="mono">0–3</b> simulate that many faces, <b className="mono">P</b>{" "}
                overrides the shield. The detector never sees an identity, only a count.
              </p>
            </div>
          </section>

          {/* ------------------------------------------------------- policy card */}
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">
                <ShieldCheck style={{ width: 13, height: 13 }} />
                shield policy
              </span>
              <span className="pill" style={{ fontSize: 9.5 }}>
                {policy.triggerAt === 1 ? "strict" : policy.triggerAt === 2 ? "balanced" : "relaxed"}
              </span>
            </div>
            <div className="panel-body stack" style={{ gap: 12 }}>
              <div className="seg" style={{ width: "100%" }}>
                {(["relaxed", "balanced", "strict"] as const).map((option) => (
                  <button
                    key={option}
                    className="seg-btn grow"
                    data-active={settings.sensitivity === option}
                    onClick={() => setSensitivity(option)}
                    type="button"
                  >
                    {option}
                  </button>
                ))}
              </div>
              <div>
                <div className="kv">
                  <span>blur when faces ≥</span>
                  <span className="v">{policy.triggerAt}</span>
                </div>
                <div className="kv">
                  <span>release when faces ≤</span>
                  <span className="v">{policy.releaseAt}</span>
                </div>
                <div className="kv">
                  <span>hold window</span>
                  <span className="v">{formatDuration(policy.holdMs)}</span>
                </div>
                <div className="kv">
                  <span>current state</span>
                  <span className="v" style={{ color: shield === "shielded" ? "var(--mint)" : "var(--ink-2)" }}>
                    {shield === "shielded" ? "shielded" : "clear"}
                  </span>
                </div>
              </div>
              <p className="muted" style={{ fontSize: 11, margin: 0 }}>
                Policy lives on the server: change it from the phone monitor and this tab
                follows within a second.
              </p>
            </div>
          </section>

          {/* ----------------------------------------------------- timeline card */}
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">
                <Clock style={{ width: 13, height: 13 }} />
                audit trail
              </span>
              <span className="pill" style={{ fontSize: 9.5 }}>
                {telemetry.events.length} entries
              </span>
            </div>
            <div className="panel-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
              <Timeline events={telemetry.events} limit={7} />
            </div>
          </section>

          {/* ------------------------------------------------------ payload card */}
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">
                <Terminal style={{ width: 13, height: 13 }} />
                what left this device
              </span>
              <span className="pill pill-safe" style={{ fontSize: 9.5 }}>
                0 frames
              </span>
            </div>
            <div className="panel-body stack" style={{ gap: 10 }}>
              <div className="spread muted mono" style={{ fontSize: 11 }}>
                <span>{uploadedBytes} bytes uploaded</span>
                <span>{telemetry.stats?.eventCount ?? 0} events logged</span>
              </div>
              <div className="payload-log">
                {payloads.length === 0 ? (
                  <div className="timeline-empty" style={{ padding: 8 }}>
                    Nothing sent yet. Counts only go out when the room changes.
                  </div>
                ) : (
                  payloads.map((payload) => (
                    <div key={payload.id} className="payload">
                      <div className="ph">
                        <span>{formatClock(new Date(payload.at).toISOString())}</span>
                        <em>{payload.bytes} B · {payload.count} event{payload.count === 1 ? "" : "s"}</em>
                      </div>
                      {payload.json}
                    </div>
                  ))
                )}
              </div>
              <p className="muted" style={{ fontSize: 11, margin: 0 }}>
                Verbatim request bodies. Open devtools → Network and you will see the same
                bytes — no image data anywhere.
              </p>
            </div>
          </section>

          {telemetry.error ? (
            <div className="panel">
              <div className="panel-body">
                <span className="pill pill-danger">transport error</span>
                <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
                  {telemetry.error}
                </p>
              </div>
            </div>
          ) : null}

          <p className="muted" style={{ fontSize: 11, margin: 0, padding: "0 4px" }}>
            Blur applies to this tab only — it cannot protect Slack, your IDE, or a native
            app. Camera light stays on by design: you can always see the sensor working.
          </p>
        </aside>
      </div>

      <div className="toast-stack">
        {toasts.map((item) => (
          <div key={item.id} className="toast" data-tone={item.tone}>
            {item.text}
          </div>
        ))}
      </div>
    </div>
  );
}
