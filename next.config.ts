import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev previews are served from a proxied origin, so keep HMR/dev requests working
  // from any sandbox/preview host instead of only localhost.
  allowedDevOrigins: ["*.e2b.app", "*.arena.ai", "*.vercel.app", "localhost:3000"],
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
