import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `NEXT_OUTPUT=standalone` is how desktop/scripts/prepare-server.mjs builds the
  // server that ships inside the Electron app. Vercel and `next dev` never set it,
  // so the web deployment output is unchanged.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // The desktop shell has its own node_modules (Electron, ~130 MB). It must never
  // be traced into the server bundle.
  outputFileTracingExcludes: {
    "*": ["./desktop/**", "./docs/**", "./scripts/**"],
  },
  // Dev previews are served from a proxied origin, so keep HMR/dev requests working
  // from any sandbox/preview host instead of only localhost.
  allowedDevOrigins: ["*.e2b.app", "*.arena.ai", "*.vercel.app", "localhost:3000"],
  async rewrites() {
    return {
      // The landing page is a static build in public/ (scripts/build-landing.mjs).
      // It is the front door of this deployment: /guard, /room and /report/* are
      // untouched Next routes on the same origin, so every CTA stays on one host.
      afterFiles: [{ source: "/", destination: "/index.html" }],
    };
  },
  async headers() {
    return [
      {
        // MediaPipe ships a multi-megabyte wasm bundle; let it cache hard.
        source: "/mediapipe/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
