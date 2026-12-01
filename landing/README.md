# Landing pages

Two independent pages in one Vite app.

| Route | Page |
| --- | --- |
| `/` | **Watched** — scroll-driven hero in dark or light: a wireframe webcam behind pinned type that turns, outlines itself and becomes the lattice |
| `/marketeam.html` | **Marketeam** — light marketing-talent hero: typewriter headline, orbiting avatars, logo ticker |

```bash
cd landing
npm install
npm run dev      # http://localhost:5174  (Marketeam at /marketeam.html)
npm run build    # typecheck + both pages into dist/ + orb geometry tests
npm run test:orb      # the camera geometry checks on their own
```

## Deployed — one site, one link

| What | Where |
| --- | --- |
| Front door | https://watched-zeta.vercel.app `/` — this page |
| Guard console | https://watched-zeta.vercel.app`/guard` |
| Room monitor / reports | `/room`, `/room/[code]`, `/report/[code]` on the same host |
| Product deep-dive | `/product` — the long-form page that used to live at `/` |
| Marketeam page | `/marketeam.html` |

The landing page used to be its own Vercel project with its own hostname, which
meant two links and a cross-origin hop for every call to action. It is now the
front door of the product deployment instead:

- `scripts/build-landing.mjs` installs this folder's dependencies, runs
  `npm run build` here (typecheck + Vite + both test suites), and copies
  `landing/dist` into the Next app's `public/`: `index.html`, `marketeam.html`,
  `assets/`. All three are git-ignored — they are built at deploy time.
- `next.config.ts` rewrites `/` to `/index.html`, so the static page is served at
  the root while `/guard`, `/room`, `/report/*` and `/api/*` stay Next routes on
  the same origin.
- `content.ts` therefore keeps `APP_URL = ""`: every call to action is a relative
  path, so nothing breaks when this moves to a custom domain.
- The root `npm run build` runs the landing first, which means a hero that fails
  its geometry tests fail the product build too.

Retiring the second project is one click — `watched-landing` was deleted once
this shipped. To bring a standalone copy back (a design review, a different
hostname): new Vercel project, root directory `landing`, framework Vite, build
`npm run build`, output `dist`, and deploy a branch that actually contains
`landing/` — the production branch is `main`, which does not.

Node 22 was pinned in `package.json` because `test:orb` runs
through `node --experimental-strip-types`.

---

# Watched page

## How it works

- `index.html` mounts `src/site/main.tsx`; `src/site/App.tsx` lays out the hero,
  the scroll driver (`useScrollProgress.ts`) and the copy in `content.ts`.
- `src/site/OrbCanvas.tsx` owns the canvas and the frame loop; the drawing lives
  in `src/site/scene.ts` and the geometry in `src/site/camera.ts`.
- `src/site/camera.ts` is geometry with no DOM in it, so it is testable. The
  device is a **surface of revolution**: a profile traced from the back plate,
  round the body, across the front, into the barrel and over the glass, then
  revolved 64 times. Cross-sections are squircles while they are body (flat
  sides, round corners), so it reads as a device rather than a jar, and the body
  is squashed vertically so it is wider than it is tall like a real webcam.
  Around 1350 vertices, 2700 faces, 2750 edges.
- `buildCamera()` in `scene.ts` builds it once, plus sparks hanging around it.
  Each frame: flat shading of the front faces (one path per brightness bucket,
  under a key light from the upper left) → depth-bucketed wireframe → batched
  nodes → the lens (aperture ring, glass rim, specular arc, blinking lamp) →
  the contour.
- **The contour is the true silhouette**, not an estimate: `meshOutline()` takes
  the edges where a front-facing triangle meets a back-facing one and walks them
  into a loop. It cannot drift off the object, it follows the corners of the
  bezel exactly, and it needed no hand-authored outline to fall out of sync.
- `camera.test.mjs` checks the things that would otherwise only show up as a
  strange glow: a closed surface (every edge shared by exactly two faces),
  winding that points out of the body, both poles wound the right way, a lens
  that is the front-most point and sits inside an open barrel, a squircle rather
  than a circle, left/right and top/bottom symmetry, a dome rather than a disc,
  deterministic sparks, and a rim that is one closed loop at every angle the
  page uses.

## The camera

The hero object is a webcam, because the product is one: Watched counts the
faces in front of a camera, so the camera is the thing the page should be about.

It is modelled the way a camera is actually made — one profile, revolved:

| part | how |
| --- | --- |
| body | squircle cross-section, 0.72 vertical squash, sides nearly parallel |
| back | flat plate with a rounded edge, not a dome |
| front plate | tapers into the bezel |
| bezel | stands 0.045 proud of the plate, squareness blended to 0 so it is round |
| barrel | steps in to the aperture ring |
| glass | a dome, so the specular wedge has something curved to sit on |

Three things make it read as an object rather than a shape:

- **It is never seen dead-on.** Face-on, a camera is a rounded square with
  circles on it. It rests at 46° and turns further as you scroll, so the depth of
  the body and the length of the barrel are always visible.
- **The lens is lit from inside.** A warm radial glow behind the glass, an
  aperture ring in cool blue at three times the alpha of the wireframe, a glass
  rim, one specular wedge up and to the left, and a small amber lamp on the bezel
  that pulses — the one thing on a camera that says it is on.
- **The light does the shaping.** Six flat-shaded brightness buckets under one
  key light, backfaces culled by winding. Before that the wireframe was a tangle
  of equal lines with no volume at all. It fades out past 40% scroll, where the
  device outgrows the frame and its faceting would be the loudest thing on
  screen.

## Light mode

The page is designed dark, and light is a second palette rather than a second
stylesheet:

- **CSS.** Every colour is a token on `:root` — background, ink, mute, hairlines,
  the translucent surfaces, the slab, the labels, the aura, the vignette. One
  `[data-theme="light"]` block at the top of `site.css` overrides them all: warm
  off-white paper (`#f2f1ec`) rather than white, ink rather than black, and the
  blue left exactly where it was so the brand survives the swap.
- **No flash.** `index.html` sets `data-theme` from `localStorage` and
  `prefers-color-scheme` in a blocking script in the head, before the first
  paint, using the same key and read order as `useTheme.ts`.
- **Canvas.** The hero has its own palette (`DARK` and `PAPER` in `scene.ts`),
  because additive light is invisible on paper: dark mode lays ink down with
  `lighter`, light mode uses ordinary compositing with dark blue lines and a
  body a shade *darker* than the page, so one key light still shapes it. Edges on
  the far side of the body are culled in light mode only — they do not glow away
  on paper, they stack up and read as smudges.
- **The switch.** Clicking the sun/moon cross-fades nothing: the new theme is
  revealed as a circle growing out of the button, using the View Transitions API
  and a `clip-path` animation on `::view-transition-new(root)`. Browsers without
  view transitions, and anyone with reduced motion turned on, get the swap with
  no sweep at all.

## Hand control

There is none on this page any more. Gestures live in the guard console, where
they do something a reader would otherwise do with a mouse: `src/lib/gestures.ts`
and `src/components/HandControl.tsx` in the app turn a page and pinch to zoom a
document. A swipe that moves you between marketing panels was a gimmick, and it
was the second home for the same camera — one copy of the pipeline, in the app,
is the honest arrangement.

## Seeing it without a browser

A canvas cannot be reviewed from the DOM, and there is often no display. So the
drawing lives in `src/site/scene.ts` — no DOM, just a context and a scroll
position — and a headless Skia canvas can run it:

```bash
npm i -D @napi-rs/canvas   # once, not a dependency of the app
npm run render:preview     # writes preview/01-rest.png … 03-outline-light.png
```

That is how the camera was checked: rendered, looked at, adjusted. It caught the
glass apex wound inside out (a hole in the middle of the lens), a body so deep
it read as a jar, an outline that doubled back on itself, and a lens ring
floating inside the glass — none of which a test would have found on its own.

Cost, measured with this script on the CPU rasteriser at 1200×780: a frame is
well under 10 ms at 1350 vertices and 2700 faces.

## Scroll states

| `--p` | What you see |
| --- | --- |
| 0 | camera at rest at three quarters, headline solid, white "Book a demo" slab, subcopy at the foot |
| 0.2 | the white slab fades out, labels start dropping away |
| 0.1–0.42 | the camera grows and turns past face-on; the glowing contour draws itself along its rim |
| 1 | mesh fills the frame, headline is a 6% ghost behind the panels |

## The two stops

1. **The hook** — "A screen that blurs itself before anyone reads it." with the
   lede explaining that faces are counted, never identified.
2. **The claim** — ~300 ms from a second face to a blurred document, and the
   audit trail that keeps counts and timestamps instead of pixels, plus the
   footnote a judge will ask about: phone cameras, mirrors and screenshots still
   see the screen.

There is no third panel. The page advertised a desktop app whose "notes" were a
link to this repository; the shell in `desktop/` is unfinished and undistributed,
so the section, the nav link, the source link and the like counter beside the
theme switch were all removed rather than softened. The landing page is the front
door of one product: the web app.

Every call to action points at the deployed app (`/guard`, `/room`), not at a
`#` anchor — and because the page is served from the same origin as the console,
those are relative paths.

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
