import type { Metadata } from "next";
import { GuardConsole } from "@/components/GuardConsole";

export const metadata: Metadata = {
  title: "Guard console — Watched",
  description:
    "A sensitive document behind an on-device face counter. Two faces in frame and the tab blurs itself.",
};

export const dynamic = "force-dynamic";

export default function GuardPage() {
  return <GuardConsole />;
}
