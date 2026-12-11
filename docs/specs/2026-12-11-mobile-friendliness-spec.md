# Mobile Friendliness Spec

Date: 2026-12-11 · Branch: `fix/mobile-friendliness`

## Audit findings (static analysis of templates/CSS/static assets)

Context: live 390px overflow measurement was attempted via a same-origin
iframe but the site sends `X-Frame-Options: deny` and the browser tool has
no viewport emulation, so findings are code-verified rather than
device-measured. Decisions confirmed 2026-12-11: scope = public site +
admin panel; media = compress + lazy/preload (files stay in static);
fix batch = all P1+P2 quick wins; Tailwind compiled build deferred.

Already good: viewport meta everywhere needed (admin via `admin_base`);
mobile nav accordion dialog; `/products/` cards and `/projects/` grid
(3→2→1) responsive; sector tabs scrollable; hero visual hidden on mobile;
most glows `max-width:100vw` or inside `overflow-hidden` sections; chat
widget breakpoints to 360px; admin tables wrapped in `overflow-x-auto`.

## Issues

1. **Media weight (P1).** Default hero `HEROO.png` is 2.1 MB decorative
   backdrop; `edushare.png`/`edushare2.png` screenshots ~0.9/0.7 MB; zero
   `srcset`, zero `loading="lazy"` anywhere; About pages ships 19 MB audio
   + 21 MB video `<source>` with no `preload="none"`;
   `static/brand/images` totals 89 MB copied by collectstatic on every
   deploy — `1.jpg`/`2.jpg`/`3.jpg`/`discus.jpg` (~28 MB) appear
   unreferenced in code (prod DB must be checked before removal).
2. **iOS focus zoom (P1).** Public/admin form inputs at `text-sm` (14px);
   Safari zooms on focus below 16px.
3. **Touch targets (P2).** Mobile nav links ≈38px, menu toggle ≈38px,
   sector tabs ≈32px, product filter tabs ≈34px high (guideline 44px).
4. **Tiny text (P2).** `text-[10px]/[11px]` used ~120× across public
   templates (contacts 29, solutions 28, about 19, partnerships 17,
   research 13).
5. **Motion (P2).** No `prefers-reduced-motion` on public pages (only
   `toast.css`); infinite chat-label float; `/projects/` Three.js hero
   renders every frame even when off-screen.
6. **Systemic (deferred).** Tailwind Play CDN JIT-compiles on-device per
   page (25 templates). Compiled build is a separate planned migration.
7. **Overflow insurance (P2).** Several public templates' `<body>` lacks
   `overflow-x-hidden`; decorative absolutes are currently contained
   per-section, but one future element can reintroduce sideways scroll.

## Changes

| Area | Change |
|---|---|
| `redesign.css` | `overflow-x: clip` on html/body (clip, not hidden, so `position: sticky` keeps working); global reduced-motion rule; ≤1024px form guard forcing 16px inputs (public + admin, incl. JS-injected fields); 44px min-height for menu toggle, theme toggle, mobile nav links/sublinks. |
| Images | `HEROO`/`edushare`/`edushare2` → WebP (≤1280px, q≈72–74), `logo.png` resized/recompressed in place; migration `0027` rewrites stored paths (`SiteContent.hero_image_url`, `ProjectImage.static_path`) and the `hero_image_url` default; originals removed. Dead JPGs removed only if prod DB shows no references. |
| Templates | `loading="lazy" decoding="async"` on below-fold images (index lower sections, about, research, products gallery, blog/donate/detail); `preload="none"` on About audio/video; `min-h-[44px]` on sector tabs + product filter tabs; `text-[10px]→text-[11px]`, `text-[11px]→text-xs` on public templates. |
| `projects.html` | Three.js loop pauses when hero off-screen (IntersectionObserver), tab hidden, or `prefers-reduced-motion`. |
| `forms.py` | `PANEL_INPUT_CLASS` and SiteContent widget classes `text-sm` → `text-base sm:text-sm` (admin inputs; CSS guard is the backstop). |
| Tests | New `brand/test_mobile.py`: viewport present on public pages, overflow/reduced-motion/input guards in CSS, lazy/preload markers, 44px tab classes, WebP paths after migration. |

## Out of scope

- Compiled Tailwind build (separate plan).
- Moving audio/video out of `static` (decision: compress/lazy only).
- Admin dense-row touch targets inside data tables (accepted remainder;
  shell-level targets and inputs are covered).
- Responsive `srcset` variants (WebP conversion is the size win here).

## Verification

```bash
cd brandtechsolution
.venv/bin/python manage.py test brand.test_mobile brand.test_showcase brand.test_site_content_form
.venv/bin/python manage.py makemigrations --check
```

Plus prod-DB reference check (via server shell) before deleting any
image files, and a post-deploy curl check of `/`, `/about/`, `/products/`.
