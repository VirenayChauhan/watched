"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { GestureTracker, type Landmark } from "@/lib/gestures";

/**
 * Hand control for the app's screens — the same one the landing page runs, so the
 * rooms (and anything else that opts in) can be driven from across the desk.
 *
 * Nothing leaves the page. The video is drawn into a small self-view in the HUD
 * and nothing else: the model reads frames, the tracker reads landmarks, and what
 * comes back out is "swipe left" or "swipe right".
 *
 * The failure this file exists to prevent: MediaPipe does not throw when its
 * graph cannot start (a missing wasm glue file, a blocked download). `send()`
 * simply never answers, so the page shows "0 fps" forever with no error. Every
 * step below — the asset preflight, the warm-up, the per-frame timeout — turns one
 * of those silent hangs into a sentence on screen.
 *
 * The model files are MediaPipe's hands solution, vendored by the landing build
 * into `public/hands`; the app serves them from the same origin at `/hands/*`.
 */

export type HandStatus = "off" | "starting" | "watching" | "unavailable";

export type HandMetrics = {
  /** Frames the model actually processed per second. */
  fps: number;
  /** A hand is in the last result. */
  hand: boolean;
  /** Palm travel across the swipe window, in image widths. */
  travel: number;
  open: boolean;
  /** A grip is being held (a pinch), and how tight it is. */
  gripped: boolean;
  zoom: number;
  /** Frames handed to the model. */
  sends: number;
  /** Frames the model threw on. */
  errors: number;
  /** Frames the model accepted and never answered — the silent failure mode. */
  stalls: number;
};

const EMPTY_METRICS: HandMetrics = {
  fps: 0,
  hand: false,
  travel: 0,
  open: false,
  gripped: false,
  zoom: 0,
  sends: 0,
  errors: 0,
  stalls: 0,
};

type HandsLike = {
  setOptions: (options: Record<string, unknown>) => void;
  onResults: (callback: (results: { multiHandLandmarks?: Landmark[][] }) => void) => void;
  send: (input: { image: HTMLVideoElement | HTMLCanvasElement }) => Promise<void>;
  initialize?: () => Promise<void>;
  close?: () => Promise<void>;
};

type Options = {
  onSwipe: (direction: "left" | "right") => void;
  /** The pinch's zoom target, every frame while the fingers are held together. */
  onZoom?: (zoom: number) => void;
  /** Called with a short description of what was just recognised. */
  onGesture?: (label: string) => void;
  /**
   * An existing camera <video> to read frames from. The guard console is already
   * running one, and opening a second stream would mean a second camera light,
   * a second permission prompt on some browsers, and two decoders for one job.
   * When this is given, no stream is opened and no self-shot is drawn: the
   * console's own preview is the self-view.
   */
  source?: RefObject<HTMLVideoElement | null>;
};

const FRAME_INTERVAL = 1000 / 24;

/** How long a hand can be missing before the HUD says so. */
const QUIET_MS = 4200;

/** A frame the model does not answer within this long has hung the graph. */
const SEND_TIMEOUT = 6000;

/** The model's own working frame — small, so a slow laptop keeps up. */
const WORK_W = 640;
const WORK_H = 480;

/**
 * Appended to every model URL, matching the landing page's tag. Bumping it is how
 * a stale cached 404 — or a stale copy of the bundle from an earlier deployment —
 * stops mattering.
 */
const ASSET_VERSION = "2";

/** Every file the solution asks locateFile() for. Checked before we start. */
const ASSETS = [
  "hands.js",
  "hands.binarypb",
  "hands_solution_packed_assets_loader.js",
  "hands_solution_packed_assets.data",
  "hands_solution_wasm_bin.js",
  "hands_solution_wasm_bin.wasm",
];

/** Bones of MediaPipe's hand model, drawn over the self-view. */
const BONES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];

/**
 * A missing asset does not make MediaPipe throw: the graph never starts and every
 * send() hangs. Ask for the files ourselves first, and name the one that is
 * missing instead of showing a stalled pipeline.
 */
async function preflight(): Promise<void> {
  for (const file of ASSETS) {
    const probe = async (method: "HEAD" | "GET") => {
      try {
        const response = await fetch(`/hands/${file}?v=${ASSET_VERSION}`, { method, cache: "no-cache" });
        return response.ok ? 200 : response.status;
      } catch {
        return 0;
      }
    };
    // HEAD is cheap; some CDNs refuse it, so ask with a GET before giving up.
    let status = await probe("HEAD");
    if (status !== 200) status = await probe("GET");
    if (status !== 200) {
      throw new Error(
        `/hands/${file} is not being served (${status || "network error"}), so the hand model cannot start`,
      );
    }
  }
}

/** Add a classic script to the document and settle when it has run. */
function injectScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset.hands = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`could not load ${src}`));
    document.head.append(script);
  });
}

/**
 * Get MediaPipe's bundle into the page.
 *
 * The plain `<script src>` is tried first. If the browser refuses it — a script
 * element has to be served as JavaScript, and anything that rewrites or gates the
 * response (a bad content type under `X-Content-Type-Options: nosniff`, an
 * extension blocking a .js URL) fails the element with nothing but an error event
 * — we fetch the same text and run it from a blob URL instead, which carries our
 * own content type. If the fetch fails too, its status and type are reported.
 */
async function loadBundle(): Promise<void> {
  type WithHands = { Hands?: unknown };
  if ((window as unknown as WithHands).Hands) return;

  const url = `/hands/hands.js?v=${ASSET_VERSION}`;
  try {
    await injectScript(url);
    if ((window as unknown as WithHands).Hands) return;
  } catch {
    /* fall through to the fetch path */
  }

  let response: Response | null = null;
  try {
    response = await fetch(url, { cache: "no-cache" });
  } catch {
    throw new Error(`${url} could not be fetched — the hand model is being blocked`);
  }
  if (!response.ok) {
    throw new Error(`${url} returned ${response.status} for the hand model`);
  }

  const text = await response.text();
  if (text.length < 1000) {
    throw new Error(
      `${url} came back as ${response.headers.get("content-type") ?? "no type"} instead of JavaScript`,
    );
  }

  const blob = new Blob([text], { type: "text/javascript" });
  const blobUrl = URL.createObjectURL(blob);
  try {
    await injectScript(blobUrl);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
  if (!(window as unknown as WithHands).Hands) {
    throw new Error("the hand model loaded but did not define itself");
  }
}

/** Resolve once the video has real pixels, or reject if the camera stays dark. */
function waitForFrames(video: HTMLVideoElement, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const check = () => {
      if (video.videoWidth > 0 && video.readyState >= 2) {
        resolve();
        return;
      }
      if (performance.now() - started > timeoutMs) {
        reject(new Error("the camera opened but never sent a frame"));
        return;
      }
      requestAnimationFrame(check);
    };
    check();
  });
}

/**
 * Paint the landmarks over the self-view. The video is CSS-mirrored, so the
 * coordinates handed in here are already mirrored — dots land under the hand the
 * way a mirror would show it.
 */
function paintHand(canvas: HTMLCanvasElement | null, marks: Landmark[] | null) {
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;

  const box = canvas.getBoundingClientRect();
  const width = Math.round(box.width) || 160;
  const height = Math.round(box.height) || 112;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (!marks || marks.length < 21) return;

  const at = (index: number) => ({ x: marks[index].x * width, y: marks[index].y * height });

  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(138, 180, 255, 0.92)";
  ctx.beginPath();
  for (const [from, to] of BONES) {
    const a = at(from);
    const b = at(to);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();

  ctx.fillStyle = "rgba(238, 242, 248, 0.95)";
  for (let index = 0; index < 21; index += 1) {
    const point = at(index);
    ctx.beginPath();
    ctx.arc(point.x, point.y, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function useHandGestures({ onSwipe, onZoom, onGesture, source }: Options) {
  const [status, setStatus] = useState<HandStatus>("off");
  const [message, setMessage] = useState("");
  const [metrics, setMetrics] = useState<HandMetrics>(EMPTY_METRICS);
  /** Has a swipe ever fired? The on-screen coach stops once it has. */
  const [swiped, setSwiped] = useState(false);

  const enabled = status === "starting" || status === "watching";
  const cleanup = useRef<(() => void) | null>(null);
  const callbacks = useRef({ onSwipe, onZoom, onGesture });
  callbacks.current = { onSwipe, onZoom, onGesture };

  /** The div the self-view lives in; the component owns it. */
  const stageRef = useRef<HTMLDivElement | null>(null);
  const elementsRef = useRef<{ video: HTMLVideoElement; canvas: HTMLCanvasElement } | null>(null);
  const metricsRef = useRef<HandMetrics>(EMPTY_METRICS);
  const messageRef = useRef("");

  const say = useCallback((next: string) => {
    if (messageRef.current === next) return;
    messageRef.current = next;
    setMessage(next);
  }, []);

  /**
   * Put the video and the overlay canvas into the HUD.
   *
   * They stay in the document even when the HUD is not painted yet: a detached
   * <video> can stop decoding, and then every send() either throws or returns
   * nothing — which looks exactly like "it is not recognising my hand".
   */
  const mount = useCallback(() => {
    const stage = stageRef.current;
    const elements = elementsRef.current;
    if (!stage || !elements) return;
    if (!stage.contains(elements.video)) stage.append(elements.video);
    if (!stage.contains(elements.canvas)) stage.append(elements.canvas);
  }, []);

  // The first render after the click is what creates the HUD; pick it up then.
  useEffect(() => {
    mount();
  });

  const stop = useCallback(() => {
    cleanup.current?.();
    cleanup.current = null;
    elementsRef.current?.video.remove();
    elementsRef.current?.canvas.remove();
    elementsRef.current = null;
    metricsRef.current = EMPTY_METRICS;
    setMetrics(EMPTY_METRICS);
    say("");
    setStatus("off");
  }, [say]);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("unavailable");
      say("this browser has no camera access — scrolling still works");
      return;
    }

    setStatus("starting");
    say("starting camera…");

    let stream: MediaStream | null = null;
    let hands: HandsLike | null = null;
    let frame = 0;

    // Shared camera: borrow the console's element, do not open a second stream.
    const shared = source?.current ?? null;

    let video: HTMLVideoElement;
    let canvas: HTMLCanvasElement | null = null;
    if (shared) {
      video = shared;
    } else {
      video = document.createElement("video");
      video.className = "hand-video";
      video.playsInline = true;
      video.muted = true;
      video.autoplay = true;
      canvas = document.createElement("canvas");
      canvas.className = "hand-overlay";
      elementsRef.current = { video, canvas };
      mount();
    }

    try {
      if (shared) {
        say("finding the console's camera…");
        await waitForFrames(shared, 4000);
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480, facingMode: "user" },
          audio: false,
        });

        video.srcObject = stream;
        await video.play().catch(() => undefined);
        await waitForFrames(video, 4000);
      }

      say("checking the hand model…");
      await preflight();

      say("loading the hand model…");
      await loadBundle();
      const Ctor = (window as unknown as { Hands?: new (config: unknown) => HandsLike }).Hands;
      if (!Ctor) throw new Error("the hand model did not define itself");

      hands = new Ctor({ locateFile: (file: string) => `/hands/${file}?v=${ASSET_VERSION}` });
      hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 0,
        // Deliberately loose: a hand half out of frame should still be tracked.
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });

      // Warm the graph up before the first frame. If it does not come up, say so:
      // a graph that never starts swallows every frame instead of erroring.
      if (hands.initialize) {
        say("warming the hand model up…");
        await Promise.race([
          hands.initialize(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("the hand model did not warm up within 25s")), 25000),
          ),
        ]);
      }

      // A local, non-null handle: the loop below closes over it, and a `let` that
      // the compiler cannot prove is still set would have to be asserted on every
      // frame.
      const model = hands;
      const tracker = new GestureTracker();
      let lastResult = performance.now();
      let seenOnce = false;

      model.onResults((results) => {
        lastResult = performance.now();
        const raw = results.multiHandLandmarks?.[0] ?? null;
        // Mirrored, so moving your hand to your right moves the dot to the right
        // of the screen — the same way a mirror, and every selfie camera, behaves.
        const landmarks = raw ? raw.map((point) => ({ x: 1 - point.x, y: point.y })) : null;
        const events = tracker.push(landmarks, performance.now());

        const readout = tracker.readout;
        metricsRef.current = {
          ...metricsRef.current,
          hand: Boolean(landmarks),
          travel: readout ? Number(readout.travel.toFixed(3)) : 0,
          open: readout ? readout.open : false,
          gripped: readout ? readout.gripped : false,
          zoom: readout && readout.gripped ? Number(readout.pinch.toFixed(3)) : 0,
        };
        if (canvas) paintHand(canvas, landmarks);

        if (!seenOnce) {
          seenOnce = true;
          setStatus("watching");
          say("swipe to turn the page · pinch to zoom");
        }

        for (const event of events) {
          if (event.kind === "swipe") {
            setSwiped(true);
            callbacks.current.onSwipe(event.direction);
            callbacks.current.onGesture?.(event.direction === "left" ? "next page →" : "← previous page");
          } else if (event.kind === "pinch") {
            callbacks.current.onZoom?.(event.zoom);
            callbacks.current.onGesture?.(`zoom ${event.zoom.toFixed(2)}×`);
          } else if (event.kind === "lost") {
            callbacks.current.onGesture?.("");
          }
        }
      });

      // Frames go in as a plain canvas: no dependence on how the browser is
      // compositing the (mirrored, rounded, clipped) self-view video.
      const work = document.createElement("canvas");
      work.width = WORK_W;
      work.height = WORK_H;
      const workCtx = work.getContext("2d");

      let busy = false;
      let stopped = false;
      let lastFrame = 0;
      let frames = 0;
      let windowStart = performance.now();
      let published = 0;

      const tick = async (now: number) => {
        if (stopped) return;
        frame = requestAnimationFrame(tick);

        // Publish the readout on its own clock, not the model's.
        if (now - published > 140) {
          published = now;
          setMetrics({ ...metricsRef.current });
          const seen = metricsRef.current;
          if (!seen.hand && now - lastResult > QUIET_MS && seen.stalls === 0 && seen.errors === 0) {
            say("no hand in frame — palm towards the camera, about an arm's length away");
          }
        }

        if (busy || now - lastFrame < FRAME_INTERVAL) return;
        if (video.readyState < 2 || !video.videoWidth) return;
        lastFrame = now;

        workCtx?.drawImage(video, 0, 0, WORK_W, WORK_H);
        busy = true;
        metricsRef.current = { ...metricsRef.current, sends: metricsRef.current.sends + 1 };

        try {
          // A send that never settles is the silent failure mode; time it out and
          // count it, so "the model is not answering" is on screen.
          await Promise.race([
            model.send({ image: work }),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error("frame timed out")), SEND_TIMEOUT),
            ),
          ]);
          lastResult = performance.now();
          frames += 1;
          if (now - windowStart >= 1000) {
            metricsRef.current = {
              ...metricsRef.current,
              fps: Math.round((frames * 1000) / (now - windowStart)),
            };
            frames = 0;
            windowStart = now;
          }
        } catch {
          metricsRef.current = { ...metricsRef.current, stalls: metricsRef.current.stalls + 1 };
          if (metricsRef.current.stalls === 3 && !metricsRef.current.hand) {
            say("the hand model stopped answering — turn hand control off and on to retry");
          }
        } finally {
          busy = false;
        }
      };

      frame = requestAnimationFrame(tick);

      cleanup.current = () => {
        stopped = true;
        cancelAnimationFrame(frame);
        // Only stop tracks this hook opened: the console's camera is its own.
        stream?.getTracks().forEach((track) => track.stop());
        void model.close?.().catch(() => undefined);
        if (!shared) video.srcObject = null;
      };
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      if (!shared) video.srcObject = null;
      void hands?.close?.().catch(() => undefined);
      if (!shared) {
        video.remove();
        canvas?.remove();
      }
      elementsRef.current = null;
      setStatus("unavailable");
      const denied = error instanceof DOMException && error.name === "NotAllowedError";
      say(
        denied
          ? "camera permission was refused — the console still works"
          : shared && error instanceof Error && /never sent a frame/.test(error.message)
            ? "the console's camera is not sending frames — start it first"
            : error instanceof Error
              ? `${error.message} — the console still works`
              : "hand tracking did not start — the console still works",
      );
    }
  }, [mount, say, source]);

  const toggle = useCallback(() => {
    if (enabled) stop();
    else void start();
  }, [enabled, start, stop]);

  useEffect(() => () => cleanup.current?.(), []);

  return { status, message, enabled, toggle, stageRef, metrics, swiped };
}
