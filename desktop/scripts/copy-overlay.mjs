// The overlay renderer is plain HTML/CSS/JS: copy it next to the compiled main
// process so __dirname/overlay/shield.html resolves in dev and inside the asar.
import { cp, mkdir } from "node:fs/promises";
import path from "node:path";

const root = path.dirname(new URL(import.meta.url).pathname);
const from = path.join(root, "..", "src", "overlay");
const to = path.join(root, "..", "dist", "overlay");

await mkdir(to, { recursive: true });
await cp(from, to, { recursive: true });
console.log(`[overlay] copied ${from} -> ${to}`);
