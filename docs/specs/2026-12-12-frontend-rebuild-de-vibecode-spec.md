# Frontend Rebuild & De-Vibecode — Specification

**Date:** 2026-12-12 · **Branch:** `feat/ui-frontend-rebuild`
**Scope:** all public pages + admin panel, knowledge library, editorial dashboard,
staff/appointments templates. **Direction:** restrained, professional, flat.
**Stack change:** Tailwind Play CDN → compiled Tailwind build (deferred from
Milestone 11, `docs/ROADMAP.md`, now executed).

## 1. Problem (audit findings, 2026-12-12)

Visual tells identified in the current UI:

- Homepage hero uses stock AI-SaaS furniture: floating glass cards with invented
  metrics (`+127.4%`, an 85% "System Optimization" bar), a pulsing badge, and a
  radial-mask faded image (`brand/templates/brand/index.html`).
- Every public page re-invents a radial-gradient glow background in a different
  palette, and most H1s end in a single gradient-text word.
- Sections repeat one rhythm (centred eyebrow + heading + identical image-top
  card grid) five times on the homepage; hover-lift + glass + pill buttons are
  applied to nearly everything.
- Admin is designed dark-only (`text-white` ×207, hardcoded `#0A101D` surfaces in
  JS) and then patched for light mode by `panel-light.css` selector hacks.

Structural tells:

- Tailwind Play CDN (runtime JIT) on 28 templates — FOUC, no purge, no build.
- Three competing stylesheets (`redesign.css` 1,818 lines / 141 `!important`,
  `styles2.css`, `header-styles.css`) plus `panel-light.css`; neighbouring pages
  load different ones, so pages do not match each other.
- Per-template `<style>` blocks (25 files), inline `style="…"` in `header.html`,
  dead assets (`componentss.js`, `magic.js` unreferenced).

## 2. Design contract (single source of truth)

All lanes implement against this contract; no lane invents its own values.

### 2.1 Stack

- **Tailwind CSS 3.4 + PostCSS + Autoprefixer**, config in
  `brandtechsolution/frontend/` (`package.json`, `tailwind.config.js`,
  `postcss.config.js`, `src/app.css`).
- Build output is **committed**: `brandtechsolution/brand/static/brand/css/app.css`
  (WhiteNoise/Docker need no Node at runtime). Run `npm run build` in
  `brandtechsolution/frontend/` after any template/JS class change.
- `content` scans every app's templates **and** static JS (admin JS injects
  HTML strings with utility classes).
- No `https://cdn.tailwindcss.com`, no inline `tailwind.config` blocks remain.

### 2.2 Tokens (`src/app.css`, CSS variables, theme-flipping)

| Token | Light | Dark |
|---|---|---|
| `--bg-primary` | `#ffffff` | `#0d0f12` |
| `--bg-card` | `#f7f7f5` | `#15181d` |
| `--bg-card-subtle` | `#ffffff` | `#1a1e24` |
| `--text-primary` | `#171a21` | `#f2f3f5` |
| `--text-secondary` | `#4c5462` | `#a7adb8` |
| `--text-tertiary` | `#7a828f` | `#7d8590` |
| `--brand-blue` (accent) | `#33348e` | `#8b93f8` |
| `--brand-warm` (secondary accent, sparing) | `#0e7a55` | `#3ecf97` |
| `--border-color` | `rgba(23,26,33,.12)` | `rgba(255,255,255,.10)` |

Notes: neutral (non-tinted) borders; brand indigo stays in the same family in
dark mode (no flip to sky); warm green darkened in light mode until it passes
text contrast. Shadows: `--shadow-sm` only; no coloured glows.

### 2.3 Type & components

- **Inter only** for sans and headings (Space Grotesk removed; `font-heading`
  utility kept, mapped to Inter, so existing classes keep working).
- `.btn-primary` — flat accent fill, white text, 6px radius, no blur, no lift;
  hover darkens only. `.btn-secondary` — flat card surface, 1px border,
  primary text. Replaces `btn-glass-*` / `btn-premium-*` everywhere.
- `.flat-card` — card background, 1px border, 10px radius, no shadow/lift.
  Replaces `glass-card` / `glass-panel` / `clean-card`.
- `.eyebrow` — 12px, uppercase, `.08em` tracking, semibold, accent colour, no icon.
- Radii discipline: buttons 6px, cards ≤10px (`rounded-2xl/3xl` → `rounded-lg/xl`
  in migrated templates), chips remain pills only for tags/status.
- No gradients as decoration (no radial glows, gradient text, gradient buttons,
  blur blobs). Functional colour (status dots, chart fills, product accent
  variables) is exempt. No `backdrop-filter` glass. No invented metrics.
- One transitional shim is permitted at the end of `app.css`, clearly commented:
  remapping legacy dark-palette text classes (`text-gray-300/400`) in light mode
  for admin JS-injected markup not yet migrated token-by-token.

### 2.4 Deleted

`redesign.css`, `styles2.css`, `header-styles.css`, `panel-light.css`,
`js/componentss.js`, `js/magic.js` (after reference check), all Tailwind CDN
tags/configs, per-page gradient `<style>` decoration.

Kept, restyled flat where they contain decoration: `toast.css`, `chat-assistant.css`,
knowledge-base `library.css` (already token-based; audit for gradients/glass).

## 3. Page-level decisions

- **Homepage hero:** plain eyebrow (no pulse), H1 with accent span, two flat
  buttons, flat bordered image (no mask fade, no floating cards, no fake
  metrics). Section headers left-aligned; card grids keep DB content but flat.
- **Public pages:** remove per-page glow backgrounds and gradient-text spans;
  headers follow the homepage pattern; auth pages become plain centred cards
  on the page background.
- **Admin:** surfaces/text token-driven (`bg-surface`, `text-primaryText`,
  `text-secondaryText`) instead of hardcoded dark palette; JS-injected markup
  migrated the same way. `text-white` survives only on filled accent buttons.
- **Editorial dashboard:** its private palette/Outfit/glass variables are
  replaced with the shared tokens (it extends `admin_base.html`).

## 4. Acceptance criteria

1. `grep -r cdn.tailwindcss.com` over templates: **0 hits**. No inline
   `tailwind.config`.
2. `npm run build` succeeds; committed `app.css` is the build output (rebuild
   produces no diff).
3. No references to the four deleted stylesheets or two dead JS files.
4. No `btn-glass-*`, `btn-premium-*`, `glass-card`, `glass-panel`, `text-gradient`
   classes remain in templates/static JS.
5. `!important` count in `frontend/src/app.css` ≤ 10 (mobile form guards only).
6. Affected Django suites pass (`brand`, plus any app whose templates changed);
   dev server smoke: every public URL + `/admin-panel/` + `/library/` returns
   200 in light and dark.
7. Mobile guards from Milestone 11 (`overflow-x: clip`, reduced-motion, 16px
   controls, 44px targets) are preserved in the new base layer.
