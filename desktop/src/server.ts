import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import net from "node:net";
import path from "node:path";

/**
 * How the desktop app gets its UI.
 *
 * The web app is a real Next app with route handlers and SSE, so the desktop
 * build ships that server *inside the app* and boots it on a loopback port using
 * Electron's own Node runtime. That makes the whole product work offline and
 * keeps a single codebase: the renderer is literally the web app.
 *
 * WATCHED_URL short-circuits all of it — that is how `npm run dev` points the
 * shell at `next dev`.
 */

export type Serving = "bundled" | "remote" | "dev";

export interface ServerHandle {
  origin: string;
  serving: Serving;
  stop: () => void;
}

export function resolveUrlKind(url: string): Serving {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(url) ? "dev" : "remote";
}

export function buildServerEnv(
  base: NodeJS.ProcessEnv,
  port: number,
): NodeJS.ProcessEnv {
  return {
    ...base,
    // Run the bundled Next server with Electron's Node instead of a system node.
    ELECTRON_RUN_AS_NODE: "1",
    NODE_ENV: "production",
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
    // Never phone home with telemetry from a privacy tool.
    NEXT_TELEMETRY_DISABLED: "1",
  };
}

export function findBundledServer(appDir: string, resourcesPath: string): string | null {
  const candidates = [
    path.join(resourcesPath, "app-server", "server.js"),
    path.join(appDir, "app-server", "server.js"),
    path.join(appDir, "..", "app-server", "server.js"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address && typeof address === "object") {
        const { port } = address;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error("Could not allocate a loopback port")));
      }
    });
  });
}

async function healthy(origin: string): Promise<boolean> {
  try {
    const response = await fetch(`${origin}/api/health`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { ok?: boolean };
    return body?.ok === true;
  } catch {
    return false;
  }
}

async function waitForHealth(origin: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await healthy(origin)) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

export async function startServer(options: {
  appDir: string;
  resourcesPath: string;
}): Promise<ServerHandle> {
  const explicit = process.env.WATCHED_URL;
  if (explicit) {
    const origin = explicit.replace(/\/$/, "");
    const serving = resolveUrlKind(origin);
    if (serving === "dev" && !(await waitForHealth(origin, 20_000))) {
      throw new Error(
        `WATCHED_URL points at ${origin}, but /api/health never answered. Start \`npm run dev\` in the repo first.`,
      );
    }
    return { origin, serving, stop: () => undefined };
  }

  const serverJs = findBundledServer(options.appDir, options.resourcesPath);
  if (!serverJs) {
    throw new Error(
      "No bundled server found. Run `npm run prepare:server` in desktop/ to build one, " +
        "or set WATCHED_URL to a running deployment.",
    );
  }

  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  let child: ChildProcess | null = spawn(process.execPath, [serverJs], {
    cwd: path.dirname(serverJs),
    env: buildServerEnv(process.env, port),
    stdio: ["ignore", "pipe", "pipe"],
  });

  child.stdout?.on("data", (chunk: Buffer) => process.stdout.write(`[server] ${chunk}`));
  child.stderr?.on("data", (chunk: Buffer) => process.stderr.write(`[server] ${chunk}`));
  child.on("exit", (code) => {
    console.log(`[watched] bundled server exited (${code})`);
    child = null;
  });

  const ready = await waitForHealth(origin, 45_000);
  if (!ready) {
    child?.kill("SIGTERM");
    throw new Error("The bundled Watched server did not become healthy in time.");
  }

  return {
    origin,
    serving: "bundled",
    stop: () => {
      if (child) {
        child.kill("SIGTERM");
        child = null;
      }
    },
  };
}
