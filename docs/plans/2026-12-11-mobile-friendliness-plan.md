# Mobile Friendliness — Implementation Plan

Spec: `docs/specs/2026-12-11-mobile-friendliness-spec.md`
Branch: `fix/mobile-friendliness` (off `master` dafe9e2)

## Step 1 — CSS guards (`redesign.css`)

- `overflow-x: clip` (with `hidden` fallback line first) on `html, body`.
- `@media (prefers-reduced-motion: reduce)`: kill animations/transitions
  and smooth scrolling globally.
- `@media (max-width: 1024px)`: form controls (excluding checkbox/radio/
  hidden/file) forced to 16px to stop iOS focus zoom — covers public
  forms, admin panel, and JS-injected inputs in one place.
- Touch targets: `.menu-toggle`, `.theme-toggle-btn`,
  `.mobile-nav-single-link`, `.mobile-sublink` → `min-height: 44px`
  (toggle also `min-width: 44px`, centered).

Commit: `feat(ui): mobile guards for overflow, motion, inputs, targets`

## Step 2 — Media weight

- Prod-DB reference check via server shell: search SiteContent fields,
  ProjectImage paths, Project/BlogPost image fields for
  `1.jpg|2.jpg|3.jpg|discus.jpg|human_centered_tech.jpg`. Delete only
  files with zero references everywhere.
- PIL: `HEROO.webp` (≤1280w q72), `edushare.webp`/`edushare2.webp`
  (≤1200w q74), `logo.png` resized ≤256w recompressed in place.
  Remove superseded PNGs.
- `hero_image_url` default → HEROO.webp; migration `0027` rewrites
  stored paths in `SiteContent.hero_image_url` +
  `ProjectImage.static_path` (exact-match, reversible).

Commit: `feat(media): WebP hero/screenshots and drop unreferenced images`

## Step 3 — Template touches

- `loading="lazy" decoding="async"` on below-fold `<img>`s: index
  (flagship, story, capabilities — not hero), about, research, products
  gallery thumbs, blog cards/detail, donate.
- About: `preload="none"` on `<audio>` and `<video>`.
- `min-h-[44px]` + `py-2.5` on solutions sector tabs and products
  filter buttons.
- Tiny text bump on public templates: `text-[10px]`→`text-[11px]`,
  `text-[11px]`→`text-xs` (sed, then diff review).

Commit: `feat(ui): lazy media, preload hints, 44px tabs, readable microtype`

## Step 4 — Three.js pause (`projects.html`)

- Gate the render loop: IntersectionObserver on the hero canvas +
  `document.visibilitychange` + `matchMedia('(prefers-reduced-motion)')`.
  rAF continues but skips rendering when hidden/reduced/off-screen.

Commit: `perf(projects): pause hero canvas when off-screen or reduced-motion`

## Step 5 — Admin inputs + tests + docs

- `forms.py`: `PANEL_INPUT_CLASS` + SiteContent widget class →
  `text-base sm:text-sm`.
- `brand/test_mobile.py` as in spec; run impacted suites.
- CHANGELOG `[Unreleased]` (Changed/Fixed), ROADMAP Milestone 11.

Commit: `feat(admin): 16px panel inputs on mobile` / `test(ui): mobile guards`
