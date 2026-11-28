import { handleError, json } from "@/lib/api";
import { buildDocument, type DocumentKind } from "@/lib/documents";

export const dynamic = "force-dynamic";

/** GET /api/documents?kind=payroll|medical&seed=... */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const kindParam = url.searchParams.get("kind");
    const kind: DocumentKind = kindParam === "medical" ? "medical" : "payroll";
    const seed = url.searchParams.get("seed") ?? `${kind}-demo-1`;
    return json({ document: buildDocument(kind, seed) });
  } catch (error) {
    return handleError(error);
  }
}
