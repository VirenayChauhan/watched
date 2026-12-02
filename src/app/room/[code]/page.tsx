import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RoomMonitor } from "@/components/RoomMonitor";
import { normalizeCode } from "@/lib/codes";
import { loadSnapshot } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const code = normalizeCode((await params).code);
  return { title: `Room ${code} — Watched` };
}

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  const snapshot = await loadSnapshot(code);
  if (!snapshot) notFound();
  return <RoomMonitor initial={snapshot} />;
}
