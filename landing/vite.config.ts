import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The preview in this environment is proxied from a sandbox host, so the dev
// server has to answer for that Host header instead of only localhost.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5174,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: "0.0.0.0",
    port: 5174,
    allowedHosts: true,
  },
});
