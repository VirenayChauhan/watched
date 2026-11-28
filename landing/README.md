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

- `src/site/OrbCanvas.tsx` owns the canvas and the frame loop; the drawing
  itself is `src/site/scene.ts`. `buildHead()` makes an icosphere (order 4:
  2562 vertices, 7680 edges, 5120 faces), pushes every vertex through
  `headPoint`, and adds 560 sparks just off that surface. Each frame: flat
  shading of the front faces (one path per brightness bucket, under a key light
  from the upper left) → depth-bucketed mesh → batched nodes → the face → the
  contour, which is the head's own silhouette lifted 4.5% outward and splined
  closed, with a faint rim even at rest so the head has an edge against the dark.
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

| landmark | head space | how |
| --- | --- | --- |
| widest (temples) | y 0.58 | 338 px of the bust |
| brow ridge | y 0.245 | 17 px above the eye line |
| eye line | y 0.15 | 208 px of 355 crown-to-chin |
| nose tip | y −0.20 | 77 px below the eye line |
| mouth | y −0.50 | a third of the way from nose to chin |
| chin | y −0.62 | upper third of the jaw |

The sculpt is `ANATOMY` in `sphere.ts`: a table of 21 landmarks, each with a
centre, a spread and a signed depth — negative pushes forward, positive carves
in. Two superciliary arches and a glabella; the nasion dip at the root of the
nose; orbital cavities with an eyeball inside each and an upper lid fold; a
nasal dorsum, tip, alae and the crease behind each; the zygomatic arch and the
hollow under it; a philtrum, two lips and the mouth line cut between them; the
mentolabial sulcus and the chin; temple hollows; the occiput. Mirrored entries
use `max()` of the two sides rather than a sum, so the halves stay identical
and the two arches read as two arches.

Three things that are not anatomy but decide whether it reads as a head:

- **The skull is not an ellipsoid.** An oval, widest at the cheekbones
  (`y 0`), with the jaw pulled in as `1 − 0.62 · below^1.6` and the crown
  domed. The sphere's south pole is compressed to 0.78 of the span (`CHIN`) so
  the head *ends* at the chin instead of tapering to a spike.
- **Hair.** Everything above the hairline is 10% proud of the skull, over a
  wide transition, and faces up there are shaded two steps darker. Without it
  the cranium is a blank dome and the head reads as an egg from every angle but
  straight on.
- **Light.** `LIGHT` is a key from the upper left and the body is flat-shaded
  into six buckets — one path and one fill per bucket, backfaces culled by
  normal. Before this the wireframe was a tangle of equal lines with no volume
  at all. It fades out past 40% scroll, where the head outgrows the frame and
  its faceting would be the loudest thing on screen.

`FACE` holds every landmark position the drawn lines need, and `ANATOMY` reads
its positions from `FACE`, so the brow is drawn on the brow ridge. Landmarks
are placed through `headSpaceDirection(px, py)` — the exact inverse of the
sculpt's crown flatten, jaw compression and hair — and `test:orb` checks that
round trip to 1e-9.

`faceFeatures()` returns twelve curves: two closed eyes, two eyelid creases,
two brows, the ridge of the nose, its base, both lips, the chin crease and the
hairline. Ears were tried and dropped twice: the mesh has no ear geometry, so
an ear outline sits on bare wireframe and reads as a floating oval.

## Seeing it without a browser

A canvas cannot be reviewed from the DOM, and there is often no display. So the
drawing lives in `src/site/scene.ts` — no DOM, just a context and a scroll
position — and a headless Skia canvas can run it:

```bash
npm i -D @napi-rs/canvas   # once, not a dependency of the app
npm run render:preview     # writes preview/01-rest.png … 04-lattice.png
```

That is how the face was checked: rendered, looked at, adjusted. It caught the
upside-down projection, the far-side features showing through the wireframe,
black wedges where flipped normals were shading folds beside the nose, and the
polygonal edge the first hairline step left on the crown — none of which a test
would have found.

Cost, measured with this script on the CPU rasteriser at 1200×780: about 9–13
ms a frame at order 4 (2562 vertices, 5120 faces), which is the budget for
60fps with headroom on a browser's GPU-backed canvas.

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
