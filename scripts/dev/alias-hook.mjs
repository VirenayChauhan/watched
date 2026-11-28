/**
 * Dev-only module hook: lets plain `node` resolve the app's `@/…` alias so
 * scripts can import real app modules (store adapters, helpers) without a
 * bundler. Used by `npm run test:store`.
 */
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const srcRoot = path.resolve(import.meta.dirname, "..", "..", "src");

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("@/")) return nextResolve(specifier, context);
    const base = path.join(srcRoot, specifier.slice(2));
    const candidate = [".ts", ".tsx", "/index.ts", "/index.tsx"]
      .map((suffix) => base + suffix)
      .find((file) => existsSync(file));
    if (!candidate) return nextResolve(specifier, context);
    return { url: pathToFileURL(candidate).href, shortCircuit: true };
  },
});
