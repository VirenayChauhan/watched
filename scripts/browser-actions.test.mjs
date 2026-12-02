/**
 * The three controls that looked dead — open report in a new tab, copy the
 * monitor link, download an export — fail in a sandboxed preview iframe because
 * the browser drops `window.open`, `navigator.clipboard` and `<a download>`
 * without an error. `src/lib/browser.ts` wraps each one with a fallback; this
 * test drives the fallbacks with a fake DOM so the behaviour is proven, not
 * assumed.
 *
 * Run with: npm run test:ui
 */
import { copyText, downloadFromHref, isEmbedded, openInNewTab } from "../src/lib/browser.ts";

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`  \x1b[31m✗\x1b[0m ${name} — ${error.message}`);
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`  \x1b[31m✗\x1b[0m ${name} — ${error.message}`);
  }
}

function eq(actual, expected, label = "") {
  if (actual !== expected) throw new Error(`${label} expected ${expected}, got ${actual}`);
}

/* ------------------------------------------------------------------ fake DOM */

const calls = {
  assigned: [],
  opened: [],
  clicked: [],
  appended: 0,
  removed: 0,
  execCommand: 0,
};

function installFakeDom({ openReturns = null, execCommand = true } = {}) {
  calls.assigned.length = 0;
  calls.opened.length = 0;
  calls.clicked.length = 0;
  calls.appended = 0;
  calls.removed = 0;
  calls.execCommand = 0;

  const makeElement = (tag) => ({
    tag,
    style: {},
    href: "",
    download: "",
    rel: "",
    value: "",
    setAttribute() {},
    focus() {},
    select() {},
    setSelectionRange() {},
    remove() {
      calls.removed += 1;
    },
    click() {
      calls.clicked.push({ tag, download: this.download });
    },
  });

  globalThis.document = {
    body: {
      appendChild(element) {
        calls.appended += 1;
        return element;
      },
      removeChild() {},
    },
    createElement: (tag) => makeElement(tag),
    execCommand: () => {
      calls.execCommand += 1;
      return execCommand;
    },
  };

  globalThis.window = {
    open: (url, target, features) => {
      calls.opened.push({ url, target, features });
      return openReturns;
    },
    location: {
      assign: (url) => calls.assigned.push(url),
    },
    setTimeout: () => 0,
  };
  // Same object for self and top: a normal, non-embedded document.
  globalThis.window.self = globalThis.window;
  globalThis.window.top = globalThis.window;

  globalThis.URL.createObjectURL = () => "blob:watched-stub";
  globalThis.URL.revokeObjectURL = () => {};
}

function setClipboard(writeText) {
  Object.defineProperty(globalThis, "navigator", {
    value: { clipboard: writeText ? { writeText } : undefined },
    configurable: true,
    writable: true,
  });
}

console.log("\nwatched · browser fallbacks\n");

test("report opens in a new tab when the browser allows it", () => {
  installFakeDom({ openReturns: { opener: {} } });
  eq(openInNewTab("/report/ABC123"), "tab");
  eq(calls.opened[0].url, "/report/ABC123");
  eq(calls.opened[0].target, "_blank");
  eq(calls.assigned.length, 0, "no in-place navigation");
});

test("the opener is severed after opening (no opener feature string, which returns null)", () => {
  const handle = { opener: {} };
  installFakeDom({ openReturns: handle });
  eq(openInNewTab("/report/ABC123"), "tab");
  eq(calls.opened[0].features, undefined, "window.open called without a features string");
  eq(handle.opener, null, "opener severed");
});

test("popup-blocked iframe: the report opens in place instead of doing nothing", () => {
  installFakeDom({ openReturns: null });
  eq(openInNewTab("/report/ABC123"), "same-tab");
  eq(calls.assigned[0], "/report/ABC123");
});

test("window.open throwing (sandbox) still navigates", () => {
  installFakeDom({ openReturns: null });
  globalThis.window.open = () => {
    throw new Error("blocked by sandbox");
  };
  eq(openInNewTab("/room/ABC123"), "same-tab");
  eq(calls.assigned[0], "/room/ABC123");
});

await testAsync("clipboard API is preferred when it works", async () => {
  installFakeDom();
  let written = null;
  setClipboard(async (text) => {
    written = text;
  });
  eq(await copyText("QYT47Q"), true);
  eq(written, "QYT47Q");
  eq(calls.execCommand, 0, "no fallback used");
});

await testAsync("clipboard rejection falls back to a hidden textarea copy", async () => {
  installFakeDom({ execCommand: true });
  setClipboard(async () => {
    throw new Error("NotAllowedError");
  });
  eq(await copyText("QYT47Q"), true);
  eq(calls.execCommand, 1, "execCommand copy attempted");
  eq(calls.appended, 1, "textarea mounted");
  eq(calls.removed, 1, "textarea cleaned up");
});

await testAsync("both clipboard paths blocked: reports failure so the UI can show the code", async () => {
  installFakeDom({ execCommand: false });
  setClipboard(async () => {
    throw new Error("NotAllowedError");
  });
  eq(await copyText("QYT47Q"), false);
});

await testAsync("no clipboard object at all (http origin) still copies", async () => {
  installFakeDom({ execCommand: true });
  setClipboard(undefined);
  eq(await copyText("QYT47Q"), true);
  eq(calls.execCommand, 1);
});

/* --------------------------------------------------------------- downloads */

async function fetchingBlob({ ok = true, disposition = 'attachment; filename="watched-QYT47Q-2026.csv"' } = {}) {
  globalThis.fetch = async () =>
    ok
      ? {
          ok: true,
          blob: async () => new Blob(["event_id,at\n1,2026"], { type: "text/csv" }),
          headers: new Headers(disposition ? { "content-disposition": disposition } : {}),
        }
      : { ok: false, status: 404, blob: async () => new Blob([]), headers: new Headers({}) };
}

await testAsync("export saves under the server's own filename", async () => {
  installFakeDom();
  await fetchingBlob();
  eq(await downloadFromHref("/api/sessions/QYT47Q/export?format=csv", "fallback.csv"), "saved");
  eq(calls.clicked.length, 1, "one download click");
  eq(calls.clicked[0].download, "watched-QYT47Q-2026.csv");
});

await testAsync("missing filename header still yields a named file", async () => {
  installFakeDom();
  await fetchingBlob({ disposition: "" });
  eq(await downloadFromHref("/api/sessions/QYT47Q/export?format=json", "watched-QYT47Q.json"), "saved");
  eq(calls.clicked[0].download, "watched-QYT47Q.json");
});

await testAsync("expired session reports failure instead of a silent no-op", async () => {
  installFakeDom();
  await fetchingBlob({ ok: false });
  eq(await downloadFromHref("/api/sessions/QYT47Q/export?format=csv", "x.csv"), "failed");
  eq(calls.clicked.length, 0, "no fake download");
});

await testAsync("network failure opens the export URL so the data is still reachable", async () => {
  installFakeDom({ openReturns: { opener: {} } });
  globalThis.fetch = async () => {
    throw new TypeError("Failed to fetch");
  };
  eq(await downloadFromHref("/api/sessions/QYT47Q/export?format=json", "x.json"), "opened");
  eq(calls.opened[0].url, "/api/sessions/QYT47Q/export?format=json");
});

test("embedding is detected so the UI can warn about preview limits", () => {
  installFakeDom();
  eq(isEmbedded(), false);
  globalThis.window.top = { name: "parent" };
  eq(isEmbedded(), true);
  globalThis.window = {
    get self() {
      throw new Error("cross-origin");
    },
    top: {},
  };
  eq(isEmbedded(), true, "cross-origin access counts as embedded");
});

console.log(
  failures.length === 0
    ? `\n\x1b[32m${passed}/${passed} browser checks passed\x1b[0m\n`
    : `\n\x1b[31m${failures.length} failed\x1b[0m: ${failures.join(", ")}\n`,
);

process.exit(failures.length === 0 ? 0 : 1);
