import { useCallback, useEffect, useRef, useState } from "react";
import { GestureTracker, type Landmark } from "./gestures";

/**
 * Hand control for the hero: a webcam, MediaPipe's hands solution running from
 * files we serve ourselves, and the gesture tracker in gestures.ts.
 *
 * Nothing leaves the page. The video element is never put in the document and
 * never drawn: the model reads frames, the tracker reads landmarks, and what
 * comes back out is "swipe left" and a zoom number. That is the same promise the
 * product makes on the panels below.
 */

export type HandStatus = "off" | "starting" | "watching" | "unavailable";

type HandsLike = {
  setOptions: (options: Record<string, unknown>) => void;
  onResults: (callback: (results: { multiHandLandmarks?: Landmark[][] }) => void) => void;
  send: (input: { image: HTMLVideoElement }) => Promise<void>;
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

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-hands]`);
    if (existing && (window as unknown as { Hands?: unknown }).Hands) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset.hands = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("hands.js failed to load"));
    document.head.append(script);
  });
}

export function useHandControl({ onSwipe, onGesture }: Options) {
  const [status, setStatus] = useState<HandStatus>("off");
  const [zoom, setZoom] = useState(1);
  const [message, setMessage] = useState("");

  const enabled = status === "starting" || status === "watching";
  const zoomRef = useRef(1);
  const targetZoom = useRef(1);
  const cleanup = useRef<(() => void) | null>(null);
  const callbacks = useRef({ onSwipe, onGesture });
  callbacks.current = { onSwipe, onGesture };

  /** Push the smoothed zoom into React at a rate the HUD can follow. */
  const publishZoom = useRef(0);

  const stop = useCallback(() => {
    cleanup.current?.();
    cleanup.current = null;
    targetZoom.current = 1;
    zoomRef.current = 1;
    setZoom(1);
    setMessage("");
    setStatus("off");
  }, []);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("unavailable");
      setMessage("this browser has no camera access — use scroll and pinch");
      return;
    }

    setStatus("starting");
    setMessage("starting camera…");

    let stream: MediaStream | null = null;
    let video: HTMLVideoElement | null = null;
    let frame = 0;

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
        audio: false,
      });

      video = document.createElement("video");
      video.playsInline = true;
      video.muted = true;
      video.srcObject = stream;
      await video.play();

      await loadScript("/hands/hands.js");
      const Hands = (window as unknown as { Hands?: new (config: unknown) => HandsLike }).Hands;
      if (!Hands) throw new Error("Hands was not defined");

      const hands = new Hands({ locateFile: (file: string) => `/hands/${file}` });
      hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 0,
        minDetectionConfidence: 0.6,
        minTrackingConfidence: 0.55,
      });

      const tracker = new GestureTracker();

      hands.onResults((results) => {
        const raw = results.multiHandLandmarks?.[0] ?? null;
        // Mirrored, so moving your hand to your right moves the dot to the right
        // of the screen — the same way a mirror, and every selfie camera, behaves.
        const landmarks = raw ? raw.map((point) => ({ x: 1 - point.x, y: point.y })) : null;
        const events = tracker.push(landmarks, performance.now());
        targetZoom.current = tracker.target;

        for (const event of events) {
          if (event.kind === "swipe") {
            callbacks.current.onSwipe(event.direction);
            callbacks.current.onGesture(event.direction === "left" ? "next →" : "← back");
          } else if (event.kind === "pinch") {
            callbacks.current.onGesture(`pinch ${event.zoom.toFixed(1)}×`);
          } else if (event.kind === "lost") {
            callbacks.current.onGesture("");
          }
        }
      });

      let busy = false;
      let lastFrame = 0;

      const tick = async (now: number) => {
        frame = requestAnimationFrame(tick);

        // Smooth the zoom every frame, and hand it to React a few times a second.
        zoomRef.current += (targetZoom.current - zoomRef.current) * ZOOM_EASE;
        if (now - publishZoom.current > 90) {
          publishZoom.current = now;
          setZoom(Number(zoomRef.current.toFixed(3)));
        }

        if (busy || !video || video.readyState < 2 || now - lastFrame < FRAME_INTERVAL) return;
        busy = true;
        lastFrame = now;
        try {
          await hands.send({ image: video });
        } catch {
          // A dropped frame is not a reason to stop watching.
        } finally {
          busy = false;
        }
      };

      frame = requestAnimationFrame(tick);
      setStatus("watching");
      setMessage("swipe to move, pinch to zoom");

      cleanup.current = () => {
        cancelAnimationFrame(frame);
        stream?.getTracks().forEach((track) => track.stop());
        void hands.close?.().catch(() => undefined);
        if (video) video.srcObject = null;
      };
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
      setStatus("unavailable");
      setMessage(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "camera permission was refused — scroll and pinch still work"
          : "hand tracking did not start — scroll and pinch still work",
      );
    }
  }, []);

  const toggle = useCallback(() => {
    if (enabled) stop();
    else void start();
  }, [enabled, start, stop]);

  useEffect(() => () => cleanup.current?.(), []);

  return { status, message, zoom, enabled, toggle };
}
