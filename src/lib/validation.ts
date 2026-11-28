import { z } from "zod";

export const sensitivitySchema = z.enum(["relaxed", "balanced", "strict"]);
export const shieldSchema = z.enum(["clear", "shielded"]);

export const eventKindSchema = z.enum([
  "session_start",
  "session_end",
  "faces_seen",
  "shield_engaged",
  "shield_released",
  "manual_peek",
  "panic",
  "setting_changed",
  "camera_lost",
  "camera_restored",
  "document_opened",
]);

/**
 * Telemetry is deliberately narrow. If a client tries to send a frame, a crop,
 * or an identity ("image", "embedding", "name", "faceBox"), zod rejects the
 * request — the wire format is part of the privacy guarantee.
 */
export const telemetryEventSchema = z
  .object({
    kind: eventKindSchema,
    faceCount: z.number().int().min(0).max(32),
    shield: shieldSchema,
    message: z.string().min(1).max(240),
    detail: z
      .record(z.union([z.string(), z.number(), z.boolean(), z.null()]))
      .optional()
      .nullable(),
    clientAt: z.string().datetime().optional(),
  })
  .strict();

export const eventsBodySchema = z
  .object({ events: z.array(telemetryEventSchema).min(1).max(25) })
  .strict();

export const createSessionBodySchema = z
  .object({
    label: z.string().max(60).optional(),
    source: z.enum(["camera", "simulation"]).optional(),
    settings: z
      .object({
        sensitivity: sensitivitySchema.optional(),
        holdMs: z.number().int().min(200).max(15000).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const patchSessionBodySchema = z
  .object({
    sensitivity: sensitivitySchema.optional(),
    holdMs: z.number().int().min(200).max(15000).optional(),
    panic: z.boolean().optional(),
    shield: shieldSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Nothing to update",
  });
