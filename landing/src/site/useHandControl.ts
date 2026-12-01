import { useCallback, useEffect, useRef, useState } from "react";
import { GestureTracker, type Landmark } from "./gestures";

/**
 * Hand control for the hero: a webcam, MediaPipe's hands solution running from
 * files we serve ourselves, and the gesture tracker in gestures.ts.
 *
 * Nothing leaves the page. The video is drawn into a small self-view in the HUD
 * and into nothing else: the model reads frames, the tracker reads landmarks,
 * and what comes back out is "swipe left", "swipe right" and a zoom number. The
 * self-view exists so the readout can be honest — when a gesture does not fire,
 * you can see whether the hand was found at all.
 *
 * The failure this file exists to prevent: MediaPipe does not throw when its
 * graph cannot start (a missing wasm glue file, a blocked download). `send()`
 * simply never answers, so the page shows "0 fps" forever with no error. Every
 * step below — the asset preflight, the warm-up, the per-frame timeout — turns
 * one of those silent hangs into a sentence on screen.
 */

export type HandStatus = "off" | "starting" | "watching" | "unavailable";

export type HandMetrics = {
  /** Frames the model actually processed per second. */
  fps: number;
  /** A hand is in the last result. */
  hand: boolean;
  /** Thumb tip to index tip, in palm widths. Pinch below PINCH_GRIP. */
  grip: number | null;
  /** Palm travel across the swipe window, in image widths. */
  travel: number;
  open: boolean;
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
  grip: null,
  travel: 0,
  open: false,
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
  /** Called with a short description of what was just recognised. */
  onGesture: (label: string) => void;
};

const FRAME_INTERVAL = 1000 / 24;

/** Zoom the tracker reports, smoothed so the object does not stutter. */
const ZOOM_EASE = 0.16;

/** How long a hand can be missing before the HUD says so. */
const QUIET_MS = 4200;

/** A frame the model does not answer within this long has hung the graph. */
const SEND_TIMEOUT = 6000;

/** The model's own working frame — small, so a slow laptop keeps up. */
const WORK_W = 640;
const WORK_H = 480;

/**
 * Appended to every model URL. Bumping it is how a stale cached 404 — or a stale
 * copy of the bundle from an earlier deployment — stops mattering.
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
  if ((window as unknown as { Hands?: unknown }).Hands) return;

  const url = `/hands/hands.js?v=${ASSET_VERSION}`;
  try {
    await injectScript(url);
    if ((window as unknown as { Hands?: unknown }).Hands) return;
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
    throw new Error(`${url} came back as ${response.headers.get("content-type") ?? "no type"} instead of JavaScript`);
  }

  const blob = new Blob([text], { type: "text/javascript" });
  const blobUrl = URL.createObjectURL(blob);
  try {
    await injectScript(blobUrl);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
  if (!(window as unknown as { Hands?: unknown }).Hands) {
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
function paintHand(
  canvas: HTMLCanvasElement | null,
  marks: Landmark[] | null,
  gripped: boolean,
  grip: number | null,
) {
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
  ctx.strokeStyle = "rgba(122, 162, 255, 0.92)";
  ctx.beginPath();
  for (const [from, to] of BONES) {
    const a = at(from);
    const b = at(to);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();

  ctx.fillStyle = "rgba(233, 240, 255, 0.95)";
  for (let index = 0; index < 21; index += 1) {
    const point = at(index);
    ctx.beginPath();
    ctx.arc(point.x, point.y, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // The pinch: a ring that closes as the fingers do, so the zoom has a cause you
  // can see instead of a number you have to trust.
  if (gripped && grip !== null) {
    const thumb = at(4);
    const index = at(8);
    ctx.beginPath();
    ctx.arc(
      (thumb.x + index.x) / 2,
      (thumb.y + index.y) / 2,
      6 + Math.max(0, 1 - grip) * 22,
      0,
      Math.PI * 2,
    );
    ctx.strokeStyle = "rgba(78, 240, 168, 0.85)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}

export function useHandControl({ onSwipe, onGesture }: Options) {
  const [status, setStatus] = useState<HandStatus>("off");
  const [zoom, setZoom] = useState(1);
  const [message, setMessage] = useState("");
  const [metrics, setMetrics] = useState<HandMetrics>(EMPTY_METRICS);
  /** Has a swipe ever fired? The on-screen coach stops once it has. */
  const [swiped, setSwiped] = useState(false);

  const enabled = status === "starting" || status === "watching";
  const zoomRef = useRef(1);
  const targetZoom = useRef(1);
  const cleanup = useRef<(() => void) | null>(null);
  const callbacks = useRef({ onSwipe, onGesture });
  callbacks.current = { onSwipe, onGesture };

  /** The div in the HUD the self-view lives in; App owns it. */
  const stageRef = useRef<HTMLDivElement | null>(null);
  const elementsRef = useRef<{ video: HTMLVideoElement; canvas: HTMLCanvasElement } | null>(null);
  const metricsRef = useRef<HandMetrics>(EMPTY_METRICS);
  const messageRef = useRef("");

  const say = useCallback((next: string) => {
    if (messageRef.current === next) return;
    messageRef.current = next;
    setMessage(next);
  }, []);

  /** Put the self-view inside the HUD, wherever React has got to. */
  const mount = useCallback(() => {
    const elements = elementsRef.current;
    if (!elements) return;
    const stage = stageRef.current;
    if (stage && elements.video.parentElement !== stage) {
      // Back to the real classes: the loose fallback is 1px and invisible.
      elements.video.className = "hand-video";
      elements.canvas.className = "hand-overlay";
      stage.append(elements.video, elements.canvas);
    } else if (!stage && !elements.video.isConnected) {
      // No HUD yet (first click, before React has painted it): keep the video in
      // the document anyway, tiny and invisible, so it keeps decoding frames.
      elements.video.className = "hand-video hand-video--loose";
      elements.canvas.className = "hand-overlay hand-overlay--loose";
      document.body.append(elements.video, elements.canvas);
    }
  }, []);

  // The first render after the click is what creates the HUD; pick it up then.
  useEffect(() => {
    mount();
  });

  /** Push the smoothed zoom into React at a rate the HUD can follow. */
  const publishZoom = useRef(0);

  const stop = useCallback(() => {
    cleanup.current?.();
    cleanup.current = null;
    elementsRef.current?.video.remove();
    elementsRef.current?.canvas.remove();
    elementsRef.current = null;
    targetZoom.current = 1;
    zoomRef.current = 1;
    metricsRef.current = EMPTY_METRICS;
    setMetrics(EMPTY_METRICS);
    setZoom(1);
    say("");
    setStatus("off");
  }, [say]);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("unavailable");
      say("this browser has no camera access — scroll and pinch still work");
      return;
    }

    setStatus("starting");
    say("starting camera…");

    let stream: MediaStream | null = null;
    let hands: HandsLike | null = null;
    let frame = 0;

    const video = document.createElement("video");
    video.className = "hand-video";
    video.playsInline = true;
    video.muted = true;
    video.autoplay = true;
    const canvas = document.createElement("canvas");
    canvas.className = "hand-overlay";
    elementsRef.current = { video, canvas };
    mount();

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
        audio: false,
      });

      video.srcObject = stream;
      await video.play().catch(() => undefined);
      await waitForFrames(video, 4000);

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

      const tracker = new GestureTracker();
      let lastResult = performance.now();
      let seenOnce = false;

      hands.onResults((results) => {
        lastResult = performance.now();
        const raw = results.multiHandLandmarks?.[0] ?? null;
        // Mirrored, so moving your hand to your right moves the dot to the right
        // of the screen — the same way a mirror, and every selfie camera, behaves.
        const landmarks = raw ? raw.map((point) => ({ x: 1 - point.x, y: point.y })) : null;
        const events = tracker.push(landmarks, performance.now());
        targetZoom.current = tracker.target;

        const readout = tracker.readout;
        metricsRef.current = {
          ...metricsRef.current,
          hand: Boolean(landmarks),
          grip: readout ? Number(readout.pinch.toFixed(3)) : null,
          travel: readout ? Number(readout.travel.toFixed(3)) : 0,
          open: readout ? readout.open : false,
        };
        paintHand(canvas, landmarks, readout ? readout.gripped : false, metricsRef.current.grip);

        if (!seenOnce) {
          seenOnce = true;
          setStatus("watching");
          say("swipe to move, pinch to zoom");
        }

        for (const event of events) {
          if (event.kind === "swipe") {
            setSwiped(true);
            callbacks.current.onSwipe(event.direction);
            callbacks.current.onGesture(event.direction === "left" ? "next →" : "← back");
          } else if (event.kind === "pinch") {
            callbacks.current.onGesture(`pinch ${event.zoom.toFixed(1)}×`);
          } else if (event.kind === "lost") {
            callbacks.current.onGesture("");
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

        // Smooth the zoom every frame, and hand it to React a few times a second.
        zoomRef.current += (targetZoom.current - zoomRef.current) * ZOOM_EASE;
        if (now - publishZoom.current > 90) {
          publishZoom.current = now;
          setZoom(Number(zoomRef.current.toFixed(3)));
        }

        // Publish the readout on its own clock, not the model's.
        if (now - published > 140) {
          published = now;
          setMetrics({ ...metricsRef.current });
          const seen = metricsRef.current;
          if (!seen.hand && now - lastResult > QUIET_MS && seen.stalls === 0) {
            say(
              seen.sends > 0
                ? "no hand in frame — palm towards the camera, about an arm's length away"
                : "the model is not getting frames from the camera",
            );
          }
        }

        if (busy || !workCtx || !video.videoWidth || now - lastFrame < FRAME_INTERVAL) return;
        busy = true;
        lastFrame = now;
        workCtx.drawImage(video, 0, 0, work.width, work.height);

        try {
          const outcome = await Promise.race([
            hands!.send({ image: work }).then(() => "ok" as const),
            new Promise<"stall">((resolve) => setTimeout(() => resolve("stall"), SEND_TIMEOUT)),
          ]);

          if (outcome === "stall") {
            const stalls = metricsRef.current.stalls + 1;
            metricsRef.current = { ...metricsRef.current, stalls };
            if (stalls === 1) {
              say("the hand model loaded but is not answering — it may be blocked by the browser");
            } else {
              say("the hand model stopped answering — turn hand control off and on to retry");
              stopped = true;
              cancelAnimationFrame(frame);
            }
            return;
          }

          frames += 1;
          metricsRef.current = { ...metricsRef.current, sends: metricsRef.current.sends + 1 };
          const elapsed = performance.now() - windowStart;
          if (elapsed > 1000) {
            metricsRef.current = {
              ...metricsRef.current,
              fps: Math.round((frames * 1000) / elapsed),
            };
            frames = 0;
            windowStart = performance.now();
          }
        } catch (caught) {
          // A dropped frame is not a reason to stop watching, but a run of them
          // is worth saying out loud rather than swallowing.
          metricsRef.current = { ...metricsRef.current, errors: metricsRef.current.errors + 1 };
          if (metricsRef.current.errors === 6 && !metricsRef.current.hand) {
            say(
              `the hand model keeps failing on this machine — ${
                caught instanceof Error ? caught.message : String(caught)
              }`,
            );
          }
        } finally {
          busy = false;
        }
      };

      frame = requestAnimationFrame(tick);

      cleanup.current = () => {
        stopped = true;
        cancelAnimationFrame(frame);
        stream?.getTracks().forEach((track) => track.stop());
        void hands?.close?.().catch(() => undefined);
        video.srcObject = null;
      };
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
      void hands?.close?.().catch(() => undefined);
      video.remove();
      canvas.remove();
      elementsRef.current = null;
      setStatus("unavailable");
      const denied = error instanceof DOMException && error.name === "NotAllowedError";
      say(
        denied
          ? "camera permission was refused — scroll and pinch still work"
          : error instanceof Error
            ? `${error.message} — scroll and pinch still work`
            : "hand tracking did not start — scroll and pinch still work",
      );
    }
  }, [mount, say]);

  const toggle = useCallback(() => {
    if (enabled) stop();
    else void start();
  }, [enabled, start, stop]);

  useEffect(() => () => cleanup.current?.(), []);

  return { status, message, zoom, enabled, toggle, stageRef, metrics, swiped };
}
