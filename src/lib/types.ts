/**
 * Shared domain types.
 *
 * Privacy contract encoded in the types themselves: there is no field anywhere
 * in this file that can hold a frame, a crop, an embedding, or an identity.
 * A session records *counts* and *transitions*, nothing else.
 */

export type Sensitivity = "relaxed" | "balanced" | "strict";
export type ShieldState = "clear" | "shielded";
export type SourceMode = "camera" | "simulation";

export type EventKind =
  | "session_start"
  | "session_end"
  | "faces_seen"
  | "shield_engaged"
  | "shield_released"
  | "manual_peek"
  | "panic"
  | "setting_changed"
  | "camera_lost"
  | "camera_restored"
  | "document_opened";

/** Threshold policy: how many faces trip the shield, and how long it stays up. */
export interface ShieldPolicy {
  sensitivity: Sensitivity;
  /** Faces at or above this count arm the shield. */
  triggerAt: number;
  /** Faces at or below this count start the release timer. */
  releaseAt: number;
  /** How long the room must stay calm before the shield lifts. */
  holdMs: number;
}

export interface SessionSettings {
  sensitivity: Sensitivity;
  /** Overrides the default hold time for the sensitivity preset. */
  holdMs: number;
}

export interface WatchEvent {
  id: number;
  code: string;
  kind: EventKind;
  /** Faces visible on the guarded device at the moment of the event. */
  faceCount: number;
  shield: ShieldState;
  message: string;
  detail: Record<string, unknown> | null;
  /** ISO-8601, server clock. */
  at: string;
}

export interface Session {
  code: string;
  label: string;
  source: SourceMode;
  settings: SessionSettings;
  faceCount: number;
  shield: ShieldState;
  /** Increments whenever the remote kill switch is pressed. */
  panicSeq: number;
  /** Monotonic counter used by the live stream to detect changes. */
  revision: number;
  createdAt: string;
  updatedAt: string;
  endedAt: string | null;
}

export interface SessionSnapshot {
  session: Session;
  events: WatchEvent[];
  stats: SessionStats;
  storage: "postgres" | "memory";
}

export interface SessionStats {
  eventCount: number;
  incidents: number;
  peakFaces: number;
  shieldedMs: number;
  /** Average ms from detection to blur, as measured on the guarded device. */
  avgResponseMs: number | null;
  firstSeenAt: string;
  lastEventAt: string;
}

export interface NewEvent {
  kind: EventKind;
  faceCount: number;
  shield: ShieldState;
  message: string;
  detail?: Record<string, unknown> | null;
  /** Client clock, for latency math. The server stamp remains authoritative. */
  clientAt?: string;
}

export interface CreateSessionInput {
  label?: string;
  source?: SourceMode;
  settings?: Partial<SessionSettings>;
}

export interface AppendResult {
  session: Session;
  events: WatchEvent[];
}

export interface WatchStore {
  readonly backend: "postgres" | "memory";
  init(): Promise<void>;
  createSession(input: CreateSessionInput): Promise<Session>;
  getSession(code: string): Promise<Session | null>;
  listSessions(limit?: number): Promise<Session[]>;
  listEvents(code: string, limit?: number): Promise<WatchEvent[]>;
  appendEvents(code: string, events: NewEvent[]): Promise<AppendResult | null>;
  updateSettings(code: string, settings: Partial<SessionSettings>): Promise<Session | null>;
  setShield(code: string, shield: ShieldState): Promise<Session | null>;
  panic(code: string): Promise<Session | null>;
  endSession(code: string): Promise<Session | null>;
}

export const SENSITIVITY_POLICY: Record<Sensitivity, ShieldPolicy> = {
  // Streaming, screen-sharing, or a second chair pulled up nearby.
  strict: { sensitivity: "strict", triggerAt: 1, releaseAt: 0, holdMs: 1800 },
  // Default: you alone are fine, a second face is a shoulder-surfer.
  balanced: { sensitivity: "balanced", triggerAt: 2, releaseAt: 1, holdMs: 2200 },
  // Only react to a crowd; useful for shared spaces and demos.
  relaxed: { sensitivity: "relaxed", triggerAt: 3, releaseAt: 1, holdMs: 2400 },
};

export function resolvePolicy(settings: SessionSettings): ShieldPolicy {
  const base = SENSITIVITY_POLICY[settings.sensitivity] ?? SENSITIVITY_POLICY.balanced;
  return { ...base, holdMs: settings.holdMs ?? base.holdMs };
}

export const EVENT_LABELS: Record<EventKind, string> = {
  session_start: "Session armed",
  session_end: "Session closed",
  faces_seen: "Room change",
  shield_engaged: "Shield engaged",
  shield_released: "Shield released",
  manual_peek: "Shield overridden",
  panic: "Remote kill switch",
  setting_changed: "Policy updated",
  camera_lost: "Camera lost",
  camera_restored: "Camera restored",
  document_opened: "Document opened",
};

/** Events that represent an actual exposure risk, not housekeeping. */
export const INCIDENT_KINDS: EventKind[] = [
  "shield_engaged",
  "manual_peek",
  "panic",
];
