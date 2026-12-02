/* Overlay renderer. Vanilla on purpose: this window has to come up in a few
   milliseconds and cannot depend on any of the app's bundles. */

const bridge = window.shieldOverlay;
const el = (id) => document.getElementById(id);

let shieldedAt = 0;
let ticker = 0;

function pad(value) {
  return String(value).padStart(2, "0");
}

function elapsedLabel() {
  if (!shieldedAt) return "";
  const seconds = Math.max(0, Math.round((Date.now() - shieldedAt) / 1000));
  return `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
}

function reasonText(state) {
  if (state.reason === "panic") {
    return "Kill switch pressed. The curtain lifts on its own, or use the button below.";
  }
  if (state.faces >= 3) {
    return `${state.faces} faces in frame. Every app on this display is covered until the room clears.`;
  }
  if (state.faces === 2) {
    return "Two faces in frame — someone is reading over your shoulder. Every app on this display is covered.";
  }
  if (state.faces === 1) {
    return "A face in frame matched this policy's trigger. The document is hidden until the room clears.";
  }
  return "The room is occupied. Every app on this display is covered.";
}

function render(state) {
  if (!state) return;

  const frost = state.mode === "frost";
  document.documentElement.dataset.mode = frost ? "frost" : "curtain";
  document.documentElement.dataset.reason = state.reason === "panic" ? "panic" : "intrusion";

  el("title").textContent = state.reason === "panic" ? "Shield down" : "Screen shielded";
  el("reason").textContent = reasonText(state);
  el("faces").textContent = String(state.faces);
  el("latency").textContent =
    typeof state.responseMs === "number" ? `${state.responseMs}ms` : "—";
  el("policy").textContent = state.sensitivity;
  el("displays").textContent = String(state.displays ?? 1);
  el("session").textContent = `session ${state.sessionCode ?? "······"}`;

  const capture = el("capture");
  capture.textContent = state.captureProtected ? "capture blocked" : "capture not blocked";
  capture.dataset.off = state.captureProtected ? "false" : "true";

  shieldedAt = Date.parse(state.at) || Date.now();

  const mode = el("mode");
  const updateMode = () => {
    mode.textContent = `${frost ? "frost" : "curtain"} · ${state.displays ?? 1} display${
      (state.displays ?? 1) === 1 ? "" : "s"
    }${elapsedLabel() ? ` · ${elapsedLabel()}` : ""}`;
  };
  updateMode();
  if (ticker) clearInterval(ticker);
  ticker = setInterval(updateMode, 1000);
}

el("lift").addEventListener("click", () => {
  const button = el("lift");
  button.disabled = true;
  button.textContent = "Lifting…";
  bridge?.lift();
});

// The overlay swallows the usual escape hatches; main enforces the rest.
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") event.preventDefault();
});

bridge?.onState(render);
bridge?.ready();
