# The 90-second demo

## Before you walk on stage

```bash
npm run dev        # or: vercel --prod, then open the URL
```

- Open `/guard` in a full-size window. Allow the camera. Wait for the badge to read **live**.
- Open `/room/<code>` on your phone (scan the QR in the right rail) and keep it visible to the audience.
- Optional: keep a second person's face out of frame until the moment you want the reveal.
- Backups, in order: the **Demo script** toggle (self-running 1 → 2 → 1 loop), the **0–3** keys, then the simulation buttons on the sensor card. If the venue Wi-Fi is hostile, the detector is already local — only the telemetry needs the network.

## The script

**0:00 — the premise.** "Every privacy screen you have seen is a piece of plastic you buy. This is the same idea as software: the webcam counts faces, never identities, and the screen protects itself."

**0:15 — show the stakes.** Switch to the **medical** document. "This is synthetic PHI. Read the second note: the patient asked that this not be discussed at the front desk. Now imagine a café."

**0:30 — the demo moment.** Wave a colleague behind your chair. The screen blurs within ~100 ms, the console logs `2 faces in frame — blurred in 94ms`, and the phone buzzes with the live count.

> Say the number out loud: *"Ninety-four milliseconds. That is not a marketing figure — it's `performance.now()` on the frame that tripped the shield."*

**0:38 — make it their document.** Click **open document** in the address bar of the guarded
window (or drag a file onto it) and pick a real PDF — a payslip, an offer letter, anything with a
number in it. "This is not our synthetic sample. This is a file from my laptop, and it has not
been uploaded: the tab rendered it from a `blob:` URL." Wave the second person in again — the
real document blurs the same way. Then open **Network** and show that opening the file produced
one tiny event (`document_opened`, a kind and a byte count) and no body at all. The filename
never leaves the tab, which is why "layoffs-2027.xlsx" is safe to open in front of an audience.

**0:45 — the second screen.** Hold up the phone. "This is the other half of the product. From across the room I can see the count, change the policy, and —" **press the kill switch** "— blur the laptop before I even reach it."

**1:00 — the receipt.** Open `/report/<code>`. "Incidents, shielded time, mean detection→blur latency, the event table. And this panel: what was recorded. Counts, transitions, a stopwatch reading. What was never recorded: frames, crops, embeddings, identities."

**1:10 — the trust play.** Open devtools → Network → `events`. "Here is the literal request body. `faceCount: 2`. There is no image field, and the API rejects one: it's `.strict()` validated. Try it."

**1:20 — hand over the camera.** "Come try it. Two people, one of you leans in — tell me if it blurs before you can read the salary number."

**1:30 — close with the limit.** "This blurs one browser tab, not your whole desktop, screenshots escape it, and it needs a camera pointed at the room. It's a speed bump with telemetry — not a vault. But it's a speed bump that can prove what happened."

## Judge Q&A — the four questions you will get

**"Is the video uploaded anywhere?"**
No. BlazeFace runs as WebAssembly in the tab and we keep one integer per frame. Open the Network tab: the only writes are `POST /api/sessions/:code/events` with counts. The API rejects extra keys — we test that in `npm run smoke`.

**"How is this different from a screen protector / privacy filter?"**
It works when you forget it, it covers the document conceptually (the whole surface), it reacts instead of always-on blurring, and it produces a record. The plastic can't tell you someone read your payroll at 14:03.

**"Couldn't a determined attacker just screenshot it?"**
Yes — that's in the honest-limits list in the product and the pitch. Screen capture, a phone camera, or a mirror behind you all bypass it. The claim is bounded on purpose: count → blur → log, in the browser surface.

**"Does it store biometric data?"**
No embeddings and no identity. Two faces means two faces. Because of that, it can't authenticate anyone — and we don't pretend it does.

**"Why server-side at all if it's on-device?"**
Because detection is local and *accountability* isn't. Postgres holds the append-only trail: incidents, latency, policy changes, kill switches. That's what makes the report shareable and the phone monitor possible — none of which requires a single frame to leave the device.

**"What's the failure mode?"**
No camera, no shield — visible in the UI as a "no eyes" badge instead of a false green dot. Denied permission in an iframe flips to simulation mode with an explanation. A failed upload re-queues the batch instead of dropping it.

## If something breaks

| Moment | Recovery |
| --- | --- |
| Camera prompt blocked | Use the rail's **0–3** buttons — same pipeline, same events, same blur. Say "the detector is real; this is the same state machine fed synthetic counts." |
| Blur doesn't fire | Check the policy pill: on `relaxed`, the trigger is 3 faces. Switch to **strict** in the rail (or from the phone) — it blurs on any face. |
| Monitor shows "reconnecting" | SSE retries on its own; the phone keeps the last state visible. If it says *session gone*, the in-memory store restarted — set `DATABASE_URL`, or arm a new session and keep both tabs in the same browser. |
| Everything is slow | Close other camera apps. Detection is ~8 fps by design; the blur does not wait for the next frame — it fires in the same tick as the detection callback. |
