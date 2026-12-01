"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { computeStats } from "@/lib/stats";
import type {
  NewEvent,
  Session,
  SessionSettings,
  SessionStats,
  SessionSnapshot,
  WatchEvent,
} from "@/lib/types";

export interface SentPayload {
  id: number;
  at: number;
  json: string;
  bytes: number;
  count: number;
}

export type Connection = "connecting" | "live" | "offline";

/** What closing a session actually produced. */
export type EndResult = { ok: true } | { ok: false; reason: string };

const FLUSH_DELAY = 550;
const MAX_BATCH = 20;

/**
 * React StrictMode mounts effects twice in development. Arming a session is not
 * idempotent, so both passes share one in-flight request instead of leaving an
 * orphaned session in the audit trail.
 */
let pendingArm: { promise: Promise<SessionSnapshot>; at: number } | null = null;

function armSession(label?: string): Promise<SessionSnapshot> {
  if (pendingArm && Date.now() - pendingArm.at < 5000) return pendingArm.promise;
  const promise = fetch("/api/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ label }),
  }).then(async (response) => {
    if (!response.ok) throw new Error(`Could not arm a session (${response.status})`);
    return (await response.json()) as SessionSnapshot;
  });
  pendingArm = { promise, at: Date.now() };
  promise.catch(() => {
    pendingArm = null;
  });
  return promise;
}

function guessLabel(): string {
  if (typeof navigator === "undefined") return "Guarded device";
  const ua = navigator.userAgent;
  const platform = /iPhone|iPad/.test(ua)
    ? "iPhone"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "Mac"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "Device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua) && !/OPR\//.test(ua)
      ? "Chrome"
      : /Safari\//.test(ua)
        ? "Safari"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : "Browser";
  return `${platform} · ${browser}`;
}

function mergeEvents(previous: WatchEvent[], incoming: WatchEvent[]): WatchEvent[] {
  if (incoming.length === 0) return previous;
  const seen = new Set(previous.map((event) => event.id));
  const next = [...previous];
  for (const event of incoming) {
    if (!seen.has(event.id)) {
      seen.add(event.id);
      next.push(event);
    }
  }
  return next.sort((a, b) => a.id - b.id).slice(-260);
}

/**
 * Session lifecycle + telemetry queue + live stream.
 *
 * The queue exists so a burst (engage → release in the same 300ms) lands as one
 * request. Every payload we actually send is kept in `payloads` so the UI can
 * show the operator the literal bytes — that inspector is the demo's trust play.
 */
export function useGuardSession(labelOverride?: string) {
  const [code, setCode] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [events, setEvents] = useState<WatchEvent[]>([]);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [payloads, setPayloads] = useState<SentPayload[]>([]);
  const [uploadedBytes, setUploadedBytes] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const codeRef = useRef<string | null>(null);
  const queueRef = useRef<NewEvent[]>([]);
  const timerRef = useRef<number | null>(null);
  const flushingRef = useRef(false);
  const payloadIdRef = useRef(1);
  const mountedRef = useRef(true);

  const emit = useCallback((event: NewEvent) => {
    queueRef.current.push({ ...event, clientAt: new Date().toISOString() });
    if (queueRef.current.length >= MAX_BATCH) {
      void flush(false);
    } else if (timerRef.current === null) {
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        void flush(false);
      }, FLUSH_DELAY);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flush = useCallback(async (keepalive: boolean) => {
    const active = codeRef.current;
    if (!active || flushingRef.current) return;
    const batch = queueRef.current.splice(0, MAX_BATCH);
    if (batch.length === 0) return;

    const body = JSON.stringify({ events: batch });
    flushingRef.current = true;
    try {
      const response = await fetch(`/api/sessions/${active}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive,
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(`${response.status} ${detail.slice(0, 120)}`);
      }
      const data = (await response.json()) as { session: Session; events: WatchEvent[] };
      if (!mountedRef.current) return;
      setSession(data.session);
      setEvents((previous) => mergeEvents(previous, data.events));
      setPayloads((previous) =>
        [
          {
            id: payloadIdRef.current++,
            at: Date.now(),
            json: body,
            bytes: new Blob([body]).size,
            count: batch.length,
          },
          ...previous,
        ].slice(0, 4),
      );
      setUploadedBytes((bytes) => bytes + new Blob([body]).size);
    } catch (caught) {
      // Put the batch back at the front so nothing is silently dropped.
      queueRef.current = [...batch, ...queueRef.current].slice(0, MAX_BATCH * 2);
      if (mountedRef.current) {
        setError(caught instanceof Error ? caught.message : "Telemetry upload failed");
      }
    } finally {
      flushingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Create the session once.
  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;

    (async () => {
      try {
        const snapshot = await armSession(labelOverride ?? guessLabel());
        if (cancelled) return;
        codeRef.current = snapshot.session.code;
        setCode(snapshot.session.code);
        setSession(snapshot.session);
        setEvents(snapshot.events);
        setConnection("live");
        try {
          window.localStorage.setItem("watched:last-code", snapshot.session.code);
        } catch {
          /* private mode */
        }
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Could not arm a session");
          setConnection("offline");
        }
      }
    })();

    return () => {
      cancelled = true;
      mountedRef.current = false;
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [labelOverride]);

  // Live stream: remote policy changes, the kill switch, and echoed events.
  useEffect(() => {
    if (!code) return;
    const source = new EventSource(`/api/sessions/${code}/stream`);

    source.onopen = () => setConnection("live");
    source.onerror = () => setConnection("offline");
    source.onmessage = (message) => {
      try {
        const data = JSON.parse(message.data) as {
          session: Session;
          events: WatchEvent[];
        };
        setSession(data.session);
        setEvents((previous) => mergeEvents(previous, data.events));
        setConnection("live");
      } catch {
        /* ignore malformed frame */
      }
    };

    return () => source.close();
  }, [code]);

  // Don't lose the last few events on navigation / tab close.
  useEffect(() => {
    const onHide = () => {
      if (queueRef.current.length > 0) void flush(true);
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [flush]);

  const updateSettings = useCallback(
    async (settings: Partial<SessionSettings>) => {
      const active = codeRef.current;
      if (!active) return;
      try {
        const response = await fetch(`/api/sessions/${active}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(settings),
        });
        if (!response.ok) throw new Error(`Policy update failed (${response.status})`);
        const snapshot = (await response.json()) as SessionSnapshot;
        setSession(snapshot.session);
        setEvents((previous) => mergeEvents(previous, snapshot.events));
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Policy update failed");
      }
    },
    [],
  );

  /**
   * Close the session and say whether the server agreed. Best-effort used to mean
   * "swallow everything", which let the interface announce a close the server
   * never wrote; the caller now decides what to tell the user.
   */
  const endSession = useCallback(async (): Promise<EndResult> => {
    const active = codeRef.current;
    if (!active) return { ok: false, reason: "no session to close" };
    await flush(false);
    try {
      const response = await fetch(`/api/sessions/${active}`, { method: "DELETE" });
      if (!response.ok) return { ok: false, reason: `server answered ${response.status}` };
      return { ok: true };
    } catch (caught) {
      return { ok: false, reason: caught instanceof Error ? caught.message : "network refused" };
    }
  }, [flush]);

  const stats: SessionStats | null = useMemo(
    () => (session ? computeStats(session, events) : null),
    [session, events],
  );

  return {
    code,
    session,
    events,
    stats,
    connection,
    payloads,
    uploadedBytes,
    error,
    emit,
    flush,
    updateSettings,
    endSession,
  };
}
