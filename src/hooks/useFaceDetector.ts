"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * MediaPipe BlazeFace (short range) running in the tab.
 *
 * Everything in this hook stays on the device: the detector reads a 320x240
 * downscale of the camera and hands us back detections. We keep the *count* and
 * throw the rest away — the video element is never drawn into anything that
 * leaves this component.
 */

type GlobalWithDetector = typeof globalThis & {
  FaceDetection?: new (config: { locateFile: (file: string) => string }) => {
    setOptions: (options: Record<string, unknown>) => void;
    onResults: (cb: (results: DetectorResults) => void) => void;
    initialize: () => Promise<void>;
    send: (input: { image: HTMLCanvasElement | HTMLVideoElement }) => Promise<void>;
    close?: () => Promise<void>;
  };
};

interface DetectorRect {
  xCenter: number;
  yCenter: number;
  width: number;
  height: number;
}

interface DetectorResults {
  detections: { boundingBox: DetectorRect }[];
}

export type DetectorStatus = "idle" | "requesting" | "warming" | "running" | "error";

const SCRIPT_SRC = "/mediapipe/face_detection.js";
const WORK_W = 320;
const WORK_H = 240;
const TICK_MS = 110;

let bundlePromise: Promise<void> | null = null;

function loadBundle(): Promise<void> {
  const w = globalThis as GlobalWithDetector;
  if (w.FaceDetection) return Promise.resolve();
  bundlePromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load the local BlazeFace bundle"));
    document.head.appendChild(script);
  });
  return bundlePromise;
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

export interface FaceDetectorOptions {
  /** Hard override for demos and for environments where the camera is blocked. */
  simulate: number | null;
  /**
   * Called once per processed frame with the smoothed face count, the moment the
   * result arrived, and the moment the frame was captured (for honest latency).
   */
  onFaces?: (faces: number, at: number, capturedAt: number) => void;
}

export function useFaceDetector({ simulate, onFaces }: FaceDetectorOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const detectorRef = useRef<InstanceType<
    NonNullable<GlobalWithDetector["FaceDetection"]>
  > | null>(null);
  const workRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const historyRef = useRef<number[]>([]);
  const busyRef = useRef(false);
  const captureAtRef = useRef(0);
  const loopRef = useRef<number | null>(null);
  const simulateRef = useRef(simulate);
  const onFacesRef = useRef(onFaces);
  const mountedRef = useRef(true);

  const [status, setStatus] = useState<DetectorStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [faces, setFaces] = useState(0);
  const [fps, setFps] = useState(0);
  const [ready, setReady] = useState(false);
  const [cameraBlocked, setCameraBlocked] = useState(false);
  const [inIframe, setInIframe] = useState(false);

  simulateRef.current = simulate;
  onFacesRef.current = onFaces;

  useEffect(() => {
    setInIframe(window.self !== window.top);
  }, []);

  // The simulation override bypasses the camera entirely.
  useEffect(() => {
    if (simulate !== null) {
      setFaces(simulate);
      const now = performance.now();
      onFacesRef.current?.(simulate, now, now);
      const canvas = overlayRef.current?.getContext("2d");
      canvas?.clearRect(0, 0, overlayRef.current?.width ?? 0, overlayRef.current?.height ?? 0);
    }
  }, [simulate]);

  const drawBoxes = useCallback((detections: { boundingBox: DetectorRect }[]) => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (canvas.width !== rect.width || canvas.height !== rect.height) {
      canvas.width = Math.max(1, Math.round(rect.width));
      canvas.height = Math.max(1, Math.round(rect.height));
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (detections.length === 0) return;

    // The <video> is object-fit: cover, so map normalized boxes through the
    // same crop the browser applies. Without this, boxes drift on 16:9 cameras.
    const video = videoRef.current;
    const vw = video?.videoWidth || 4;
    const vh = video?.videoHeight || 3;
    const scale = Math.max(canvas.width / vw, canvas.height / vh);
    const drawW = vw * scale;
    const drawH = vh * scale;
    const offsetX = (canvas.width - drawW) / 2;
    const offsetY = (canvas.height - drawH) / 2;

    ctx.lineWidth = 2;
    ctx.font = "600 11px ui-monospace, monospace";

    detections.forEach((detection, index) => {
      const { xCenter, yCenter, width, height } = detection.boundingBox;
      const x = offsetX + (xCenter - width / 2) * drawW;
      const y = offsetY + (yCenter - height / 2) * drawH;
      const w = width * drawW;
      const h = height * drawH;
      const intruder = index > 0;
      ctx.strokeStyle = intruder ? "rgba(255,184,77,0.95)" : "rgba(78,240,168,0.95)";
      ctx.fillStyle = intruder ? "rgba(255,184,77,0.95)" : "rgba(78,240,168,0.95)";
      ctx.strokeRect(x, y, w, h);
      const label = intruder ? `face ${index + 1}` : "you";
      ctx.fillText(label, x + 3, Math.max(11, y - 5));
    });
  }, []);

  const handleResults = useCallback(
    (results: DetectorResults) => {
      const count = results.detections.length;
      historyRef.current = [...historyRef.current.slice(-4), count];
      const smoothed = medianOf(historyRef.current.slice(-3));
      const at = performance.now();
      drawBoxes(results.detections);
      if (simulateRef.current !== null) return;
      setFaces(smoothed);
      onFacesRef.current?.(smoothed, at, captureAtRef.current || at);
    },
    [drawBoxes],
  );

  const clearLoop = useCallback(() => {
    if (loopRef.current !== null) {
      window.clearInterval(loopRef.current);
      loopRef.current = null;
    }
  }, []);

  const start = useCallback(async () => {
    if (!mountedRef.current) return;
    clearLoop();
    setError(null);
    setStatus("requesting");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("This browser exposes no camera API");
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: false,
      });

      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setCameraBlocked(false);

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        await video.play().catch(() => undefined);
      }

      setStatus("warming");
      await loadBundle();

      const w = globalThis as GlobalWithDetector;
      if (!w.FaceDetection) throw new Error("BlazeFace global missing after load");

      if (!detectorRef.current) {
        const detector = new w.FaceDetection({
          locateFile: (file) => `/mediapipe/${file}`,
        });
        // selfieMode stays off: the preview and the overlay are CSS-mirrored, so
        // detector coordinates and drawn boxes share one coordinate space.
        detector.setOptions({ model: "short", selfieMode: false, minDetectionConfidence: 0.6 });
        detector.onResults(handleResults);
        detectorRef.current = detector;
      }

      await Promise.race([
        detectorRef.current.initialize(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Detector warm-up timed out")), 30000),
        ),
      ]);

      if (!mountedRef.current) return;
      setReady(true);
      setStatus("running");

      if (!mountedRef.current) return;
      if (!workRef.current) {
        const work = document.createElement("canvas");
        work.width = WORK_W;
        work.height = WORK_H;
        workRef.current = work;
      }

      let frames = 0;
      let windowStart = performance.now();

      loopRef.current = window.setInterval(async () => {
        const videoEl = videoRef.current;
        const detector = detectorRef.current;
        const work = workRef.current;
        if (!videoEl || !detector || !work || busyRef.current) return;
        if (videoEl.readyState < 2 || simulateRef.current !== null) return;

        busyRef.current = true;
        try {
          const ctx = work.getContext("2d", { willReadFrequently: false });
          captureAtRef.current = performance.now();
          ctx?.drawImage(videoEl, 0, 0, WORK_W, WORK_H);
          await detector.send({ image: work });
          frames += 1;
          const elapsed = performance.now() - windowStart;
          if (elapsed > 1200) {
            setFps(Math.round((frames * 1000) / elapsed));
            frames = 0;
            windowStart = performance.now();
          }
        } catch {
          /* transient MediaPipe hiccups shouldn't kill the loop */
        } finally {
          busyRef.current = false;
        }
      }, TICK_MS);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      if (!mountedRef.current) return;
      const denied =
        /denied|not allowed|permission/i.test(message) || (caught as { name?: string })?.name === "NotAllowedError";
      setCameraBlocked(denied);
      setStatus("error");
      setError(
        denied
          ? "Camera permission was declined, so the guard has no eyes."
          : message,
      );
    }
  }, [clearLoop, handleResults]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (loopRef.current !== null) window.clearInterval(loopRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      detectorRef.current?.close?.().catch(() => undefined);
      detectorRef.current = null;
    };
  }, []);

  const stop = useCallback(() => {
    clearLoop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus("idle");
    setFaces(0);
  }, [clearLoop]);

  return {
    videoRef,
    overlayRef,
    status,
    error,
    faces,
    fps,
    ready,
    cameraBlocked,
    inIframe,
    start,
    stop,
    restart: start,
  };
}
