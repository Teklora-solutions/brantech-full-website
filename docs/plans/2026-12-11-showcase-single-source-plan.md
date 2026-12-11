# Showcase Single-Source & Hardening — Implementation Plan

Spec: `docs/specs/2026-12-11-showcase-single-source-spec.md`
Branch: `fix/showcase-single-source` (off `master`)

Baseline on `master` (pre-existing failures, to be fixed where noted):
`test_showcase` = 2 failures (stale phase-dot assertion; query count 4≠5
incl. SiteContent context lookup) + 1 error (paginated list API vs.
bare-array expectation in test and in public `/projects/` JS).

## Step 1 — `/projects/` encoding + pagination (D4)

- `api_views.project_detail` GET: add `readme_html` via
  `render_markdown(project.readme_content or '')`.
- `projects.html`: inline `escapeHtml`/`safeUrl` (same semantics as
  `admin/core.js`); apply to title, description, alt, `github_role`,
  commit count, and every `href`/`src`; consume `data.results`;
  modal renders `readme_html`; drop `marked` if unused.
- Tests: fix list test to `payload['results']`; add sanitised-`readme_html`
  test (script/event-handler stripped, formatting kept).

Commit: `fix(projects): escape API interpolations and sanitise README HTML`

## Step 2 — CSS-variable theming on `/products/` (D3)

- `products.html` `<style>`: `--accent/--fill/--glow/--chip-text` on
  `.product-card`; `.accent-text`, `.accent-bg-10`, `.accent-border-20`,
  `.accent-border-30`, `.accent-chip-text`, `.spotlight-glow` via
  `color-mix()`. Replace all 11 DB-driven arbitrary classes; phase dot
  becomes inline `background-color` + animation class.
- Tests: theming assertions check CSS variables/inline styles; phase-dot
  test checks inline colour + animation classes; query-count test 4→5
  with comment (SiteContent context lookup).

Commit: `refactor(products): drive card theming from CSS variables`

## Step 3 — Remove `Project.featured` (D2), schema part 1

- `models.py`: remove field; add flagship fields to `Project`; add
  `SiteContent.flagship_project` FK. `makemigrations` → `0024`
  (adds + `RemoveField(featured)`).
- `api_views.py`, `github_service.py`: drop `featured` everywhere;
  add flagship scalars to `SHOWCASE_SCALARS`.
- `admin.py`: drop from list display/filter/fieldsets; add
  "Homepage flagship" fieldset.
- Templates/JS: `_projects.html` checkbox, `project_detail.html` badge,
  `admin/projects.js` pill + form line, `admin/github.js` status panel,
  `admin/core.js` featured normalisation scoped to blog posts.
- `brand/tests.py`: remove `featured` kwarg/assertions for projects.
- **Hold migration `0025` (data) and `0026` (drop flagship_*)** until the
  model/template move in Step 4 is ready — actually generate `0024` only
  after Step 4's model edits are complete, or generate incrementally and
  rename. Simpler: do Steps 3+4 model edits first, then migrate in
  `0024` (adds + featured removal) → `0025` (data) → `0026` (drops).

Commit: `refactor(projects): remove the unused featured flag`

## Step 4 — Flagship single-source (D1)

- `0025` data migration: copy `SiteContent.flagship_*` → EduShare
  `Project` fields; create Problem/Solution `ProjectNote`s (idempotent);
  set `SiteContent.flagship_project`. Reverse copies back and deletes
  those notes.
- `index.html`: render from `flagship` (context var from `index()`),
  notes loop, CTA `/products/#{{ flagship.slug }}`.
- `views.index`: resolve FK → fallback slug `edushare`; prefetch
  `notes`, `gallery`.
- `forms.py`: remove flagship fields/text/cleaners/group.
- `models.py`: remove `SiteContent.flagship_*`; `makemigrations` → `0026`.
  `0024` depends on `0023`; `0025` on `0024`; `0026` on `0025`.
- Tests: `test_showcase` EduShare notes expectations (2 notes; excluded
  from the "no notes" group); new homepage-flagship tests (renders from
  Project row; editing the row changes the homepage; missing flagship
  renders no section and does not crash).
- `test_site_content_form`: no flagship references exist today; ensure
  the suite still passes after the form shrinks.

Commit: `refactor(homepage): render flagship from the Project row`

## Step 5 — Docs & verification

- `CHANGELOG.md` `[Unreleased]`: Changed (flagship single-source, CSS-var
  theming, featured removal), Fixed (`/projects/` escaping + README
  sanitisation + paginated list consumption).
- `docs/ROADMAP.md`: add/check the showcase milestone item.
- `README.md`: only if it documents flagship/`featured` (check first).
- Run `brand` tests + `makemigrations --check`; manual browser pass on
  `/`, `/products/`, `/projects/`.
