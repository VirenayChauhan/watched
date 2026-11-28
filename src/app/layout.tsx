import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "Watched — the screen that guards itself",
  description:
    "On-device face counting that blurs your screen in ~100ms when someone walks up behind you. Frames never leave the browser; the server only ever sees counts.",
  applicationName: "Watched",
  openGraph: {
    title: "Watched — the screen that guards itself",
    description:
      "A privacy screen as software: the webcam counts faces, never identities. Shoulder-surfer detected → screen blurs in <300ms.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#05070b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-shield="off"
      className={`${GeistSans.variable} ${GeistMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
