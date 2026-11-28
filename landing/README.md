# Landing pages

Two independent pages in one Vite app.

| Route | Page |
| --- | --- |
| `/` | **Watched** — dark, scroll-driven hero: a point-cloud head behind pinned type that turns to profile and outlines itself, a lattice, and the pitch |
| `/marketeam.html` | **Marketeam** — light marketing-talent hero: typewriter headline, orbiting avatars, logo ticker |

```bash
cd landing
npm install
npm run dev      # http://localhost:5174  (Marketeam at /marketeam.html)
npm run build    # typecheck + both pages into dist/ + orb geometry tests
npm run test:orb # the head geometry checks on their own
```

---

# Watched page

## How it works

One `<canvas>` fixed behind everything, two 100vh panels in front, and a single
CSS variable.

- `src/site/OrbCanvas.tsx` builds an icosphere (order 3: 642 vertices, 1920
  edges), pushes every vertex through `headPoint` so the ball becomes a head
  (narrower than it is deep, tapered jaw, brow ridge, nose, lips), adds 520
  sparks just off that surface, sways it, turns it towards profile as you
  scroll, projects it with a weak perspective, and draws it additive: warm core
  → depth-bucketed mesh → nodes → two eye keypoints → a glowing contour that is
  the head's own silhouette, lifted 4.5% outward and splined closed.
- `src/site/sphere.ts` is the geometry with no DOM in it, so it is testable —
  `npm run test:orb` (27 checks) asserts unit vertices, deduped edges, a closed
  surface (every edge shared by exactly two faces), deterministic dust, a
  deformed head rather than a ball (nose front-most, jaw tapering, exact
  mirror symmetry, the sockets carved in and the brow ridge standing out, both
  lips in front of the slit between them, features confined to the front
  hemisphere), that the landmarks invert the sculpt exactly, and that the
  contour sits on the mesh's own points with no dent in it.
  There is no hand-authored face outline to fall out of sync: the contour is
  `silhouette(projectedPoints)`, so it cannot be wrong.

## The face

The proportions are measured off a three-quarter bust of a Roman head rather
than invented. Taking the cheekbone width as 1.44 head-space units:

| landmark | head space | source |
| --- | --- | --- |
| widest (temples) | y 0.58 | 338 px of the bust |
| brow ridge | y 0.245 | 17 px above the eye line |
| eye line | y 0.15 | 208 px of 355 crown-to-chin |
| nose tip | y −0.22 | 77 px below the eye line |
| mouth | y −0.50 | a third of the way from nose to chin |
| chin | y −0.68 | 355 px |

`FACE` holds every landmark once. The sculpt reads it and so does the drawing:
`faceFeatures()` returns ten curves — two closed eyes, two brows, the ridge of
the nose, its base, both lips, the chin crease and the hairline. They are placed
through `headSpaceDirection(px, py)`, the exact inverse of the sculpt (crown
flatten and jaw compression included), so a landmark asked for at the eye socket
lands *on* the eye socket; `test:orb` checks that round trip to 1e-9.

Three things about the silhouette, all of them learnt by rendering it:

- The skull is an oval, widest at the cheekbones, with the jaw pulled in hard
  (`1 − 0.62 · below^1.6`) toward a narrow chin.
- The sphere's south pole is not allowed to be the chin. Below the mouth the
  height is compressed into 0.78 of its span (`CHIN`), so the head *ends* at the
  chin instead of tapering to a point; without it the jaw reads as a spike.
- Ears were tried and dropped. The mesh has no ear geometry, so an ear outline
  sits on bare wireframe and reads as a floating oval — worse than no ears.

## Seeing it without a browser

A canvas cannot be reviewed from the DOM, and there is often no display. So the
drawing lives in `src/site/scene.ts` — no DOM, just a context and a scroll
position — and a headless Skia canvas can run it:

```bash
npm i -D @napi-rs/canvas   # once, not a dependency of the app
npm run render:preview     # writes preview/01-rest.png … 04-lattice.png
```

That is how the face was checked: rendered, looked at, adjusted. It is also how
the upside-down projection and the far-side features showing through the
wireframe were caught — neither is visible in a test.

## Scroll states

| `--p` | What you see |
| --- | --- |
| 0 | orb at rest, headline solid, white "Book a demo" slab, subcopy at the foot |
| 0.2 | white slab fades out, the `77 ♥` pill fades in, labels start dropping away |
| 0.1–0.42 | the head grows and turns towards profile; the glowing contour draws itself along its silhouette |
| 1 | mesh fills the frame, headline is a 6% ghost behind the panels |

## The three panels

1. **The hook** — "A screen that blurs itself before anyone reads it." with the
   lede explaining that faces are counted, never identified.
2. **The claim** — ~300 ms from a second face to a blurred document, and the
   audit trail that keeps counts and timestamps instead of pixels.
3. **The ceiling** — the web build shields one tab, the desktop app covers the
   display, plus the footnote a judge will ask about: phone cameras, mirrors and
   screenshots still see the screen.

Every call to action points at the deployed app
(`https://watched-zeta.vercel.app/guard`), not at a `#` anchor.

`prefers-reduced-motion` renders a single static frame and turns off smooth
scrolling.

---

# Marketeam page (`/marketeam.html`)

A standalone React + Vite single-page hero: header, typewriter headline with a
pointer cursor, four orbiting avatars rings with a 20k+ counter in the middle,
and an infinite partner-logo ticker. No animation library — CSS keyframes for
everything except the typewriter and the count-up.

```bash
cd landing
npm install
npm run dev      # http://localhost:5174
npm run build    # typecheck + static build into landing/dist
npm run preview  # serve the build
```

## Where things live

| File | What it does |
| --- | --- |
| `src/App.tsx` | the four regions: header, hero left, hero right, ticker |
| `src/data.ts` | copy, asset URLs, orbit geometry, avatar list, partner logos |
| `src/hooks/useTypewriter.ts` | 35 ms/char after a 400 ms delay, returns `{ typed, typing, done }` |
| `src/hooks/useCountUp.ts` | 0 → 20 over 2 s with easeOutCubic after 1.2 s |
| `src/components/Orbits.tsx` | four rings + nine avatars + the centre disc |
| `src/styles/*.css` | base (buttons, easings, entrance), header, hero, orbits, ticker, responsive |

## Two details worth knowing

**The rings turn, the faces do not.** Each rider is two nested transforms: a
static `.avatar-slot` places it with `rotate(angle) translateX(radius)`, and
`.avatar-spin` runs the ring's own duration in reverse. The rotation cancels,
the position still travels — so nobody orbits upside down, and no JS is
involved.

**The border is a mask, not a border.** `.btn-border-wrap::before` paints a
`conic-gradient(from var(--border-angle), …)` on a 3 px-padded box and masks out
everything but the ring, while `@property --border-angle` animates the angle
0 → 360° in 3 s. A plain `border` cannot hold a gradient; this can, and it
rotates.

## Responsive

`--circles-scale` on `:root` drives both the transform and the space the
visualisation takes up (so scaling never leaves a 720 px hole): 1 → 0.85 at
1280, 0.7 and a stacked layout at 1024, 0.5 and no nav at 768, 0.4 at 480.

## Notes

- Fonts come from Google Fonts (Inter 400/500/600/700, Urbanist 600/700); the
  background image, avatars and partner logos are hot-linked from the URLs in
  `src/data.ts`.
- `prefers-reduced-motion` short-circuits the typewriter and counter to their
  final values and collapses the CSS animations.
- This app is independent of the Watched Next.js app in the repo root; Vercel
  can deploy it with **Root Directory: `landing`** (framework preset: Vite).
