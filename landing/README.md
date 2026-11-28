# Marketeam — landing page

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
