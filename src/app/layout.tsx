import type { Metadata, Viewport } from "next";
// Self-hosted, from npm rather than fonts.googleapis.com: a page that argues
// about who sees your traffic should not leak a request to Google to render its
// own type. The faces are the landing page's — Inter Tight for display, Inter for
// body, JetBrains Mono for the instrument labels.
import "@fontsource-variable/inter";
import "@fontsource-variable/inter-tight";
import "@fontsource-variable/jetbrains-mono";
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
  themeColor: "#050507",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-shield="off">
      <body>{children}</body>
    </html>
  );
}
