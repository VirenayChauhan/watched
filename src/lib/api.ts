import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { normalizeCode } from "@/lib/codes";

export function json<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, {
    ...init,
    headers: {
      "Cache-Control": "no-store",
      ...(init?.headers ?? {}),
    },
  });
}

export function fail(status: number, message: string, extra?: Record<string, unknown>) {
  return json({ error: message, ...extra }, { status });
}

export function handleError(error: unknown) {
  if (error instanceof ZodError) {
    return fail(422, "Payload rejected by the telemetry schema", {
      issues: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
  }
  console.error("[watched] api error", error);
  const message = error instanceof Error ? error.message : "Unexpected server error";
  return fail(500, message);
}

export function codeFromParam(raw: string): string {
  return normalizeCode(decodeURIComponent(raw));
}

export function arrayBufferResponse(body: string, filename: string, contentType: string) {
  return new Response(body, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
