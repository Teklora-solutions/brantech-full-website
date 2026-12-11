# Showcase Single-Source & Hardening Spec

Date: 2026-12-11 · Branch: `fix/showcase-single-source`

## Problem

An audit of how Teklora showcases products surfaced four integrity issues:

1. **Duplicated flagship content.** EduShare Africa's homepage "flagship"
   block lives on the `SiteContent` singleton (`flagship_*` fields), while the
   same product also exists as a `Project` row driving `/products/`. The two
   copies (title, badge, description, image, CTA) can drift silently.
2. **Dead curation flag.** `Project.featured` is labelled "Featured on
   Homepage" in the admin, but nothing public reads it — no view filters on
   it, and the homepage renders `SiteContent` instead. It coexists with the
   real curation mechanism (`showcase` + `phase`).
3. **Unsanitised interpolation on `/projects/`.** The public projects grid
   and modal interpolate API fields (`title`, `github_role`, URLs, README
   markdown via `marked.parse()`) into `innerHTML` without escaping.
   Server-side markdown elsewhere is already sanitised (`nh3` allowlist in
   `brand/markdown_utils.py`), so the modal is inconsistent with the rest of
   the site. The admin bundle already has `escapeHtml`/`safeUrl` helpers
   (`admin/core.js`); the public page does not use them.
4. **DB-driven Tailwind arbitrary classes.** `products.html` generates
   classes like `bg-[{{ product.fill }}]/10` from accent colours stored in
   the database. These only work because the Tailwind Play CDN scans the
   live DOM; they silently break if the site ever moves to a compiled
   Tailwind build (where unknown classes are purged).

Adjacent pre-existing breakage found while baselining tests:
`GET /api/projects/` is paginated (`{results, pagination}`) but both
`test_the_list_carries_the_showcase_fields` and the public `/projects/` JS
expect a bare array — the public grid renders nothing.

## Decisions (confirmed 2026-12-11)

- **D1 — Flagship moves onto `Project`.** `SiteContent` keeps only a
  `flagship_project` FK pointer. Flagship copy moves to new `Project`
  fields; Problem/Solution become `ProjectNote` rows (the existing model
  for titled panels — HoloDesk already uses it). The homepage resolves the
  FK (falling back to slug `edushare`) and renders from that one row.
  Consequence: EduShare's card on `/products/` gains the two notes panels,
  matching HoloDesk's structure.
- **D2 — `Project.featured` is removed.** Column, API fields, admin UI,
  detail-page badge, and tests. `showcase`/`phase` remain the single
  curation mechanism. Any production rows lose a flag that did nothing.
- **D3 — Theming via CSS custom properties.** Each product card sets
  `--accent`, `--fill`, `--glow`, `--chip-text`; a few plain CSS classes in
  `products.html` use `var()` + `color-mix()` for tints. Works with or
  without the CDN JIT; no build step. Phase dots use inline
  `background-color`.
- **D4 — `/projects/` output encoding.** Reuse the `escapeHtml`/`safeUrl`
  pattern from `admin/core.js` inline on the public page, and add a
  server-sanitised `readme_html` (existing `render_markdown`) to the
  project-detail API; the modal renders that instead of `marked.parse()`.
  `readme_content` stays in the API for the admin panel.

## Changes

| Area | Change |
|---|---|
| `brand/models.py` | Add flagship fields + `SiteContent.flagship_project` FK; remove `Project.featured`; remove `SiteContent.flagship_*`. |
| Migrations | `0024` schema adds + featured removal; `0025` data copy SiteContent → EduShare `Project` (+ notes, FK) and reverse copy-back; `0026` drops `SiteContent.flagship_*`. |
| `brand/views.py` | `index()` resolves and passes `flagship` project (prefetched notes/gallery). |
| `brand/templates/index.html` | Flagship block renders from `flagship`; notes loop replaces the two hardcoded problem/solution blocks; CTA href derived as `/products/#{{ flagship.slug }}`. |
| `brand/forms.py` | `SiteContentForm`: flagship fields, text fields, cleaners, and the "Landing page · Flagship" group removed. |
| `brand/admin.py` | `featured` out of list/filter/fieldsets; new "Homepage flagship" fieldset on `ProjectAdmin`. |
| `brand/api_views.py` | `featured` removed from list/detail/create/update; `readme_html` added to detail; flagship scalars join `SHOWCASE_SCALARS` (read + write-if-present). |
| `brand/github_service.py` | `featured` removed from the serialised dict. |
| `products.html` | CSS-variable theming (D3); no `bg-[{{ … }}]` classes remain. |
| `projects.html` | `escapeHtml`/`safeUrl` applied to every interpolation; paginated list (`data.results`) consumed correctly; modal uses `readme_html`; `marked` script removed if now unused. |
| Admin JS/templates | `featured` checkbox, pills, "Featured Status" panel, and detail badge removed (`_projects.html`, `project_detail.html`, `admin/projects.js`, `admin/github.js`, `admin/core.js` scoped to blog posts). |
| Tests | Baseline fixes (paginated list, phase dots, query count 5 incl. SiteContent lookup); theming assertions → CSS variables; EduShare notes expectations; new tests: sanitised `readme_html`, homepage flagship single-source. |

## Out of scope

- Admin-panel form fields for the new flagship scalars (read/write via API
  and Django admin now; panel UI is a follow-up).
- Migrating the Tailwind Play CDN to a compiled build (25 templates).
- `marked` usage inside the staff admin panel (authenticated, staff-only
  context; unchanged).

## Verification

```bash
cd brandtechsolution
.venv/bin/python manage.py test brand.test_showcase brand.test_site_content_form brand.tests
.venv/bin/python manage.py makemigrations --check --dry-run
```

Plus a manual pass on `/`, `/products/`, `/projects/` (grid loads, modal
README renders, filters/lightbox/charts still work).
