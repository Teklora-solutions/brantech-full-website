# Frontend Rebuild & De-Vibecode — Execution Plan

Spec: `docs/specs/2026-12-12-frontend-rebuild-de-vibecode-spec.md`
Branch: `feat/ui-frontend-rebuild`

## Sequencing

Worktree lanes branch from a clean HEAD, so the foundation lands and is
committed first; template lanes then run in parallel isolated worktrees and
their patches are integrated by the parent. One writer per worktree.

### Phase 0 — Contract (parent, committed)

- This spec + plan; `node_modules/` gitignored.

### Phase 1 — Foundation (worker, main checkout, parent reviews + commits)

- `brandtechsolution/frontend/`: `package.json` (tailwindcss ^3.4, postcss,
  autoprefixer), `tailwind.config.js`, `postcss.config.js`, `src/app.css`.
- Tailwind config: `darkMode: 'class'`; content = all
  `brandtechsolution/*/templates/**/*.html` + `brand/static/brand/js/**/*.js`
  + `knowledge_base/static/**/*.js`; colours are the token variables wrapped
  in `color-mix(... calc(<alpha-value> * 100%) ...)` so opacity modifiers
  (`bg-brandBlue/10`) work compiled (pattern already used by the admin CDN
  config); `fontFamily`: sans/heading = Inter, mono = ui-monospace stack;
  keep `letterSpacing.tightest`.
- `src/app.css`: `@tailwind base/components/utilities` + token layer (§2.2 of
  spec) + base guards (Milestone 11: overflow clip, reduced-motion, 16px
  mobile controls, 44px targets), `.btn-primary`, `.btn-secondary`,
  `.flat-card`, `.eyebrow`, nav/mobile-nav styles ported from `redesign.css`
  (header markup relies on `.premium-nav*`, `.mobile-nav-*`, `.theme-toggle-btn`,
  `.mega-menu-*` classes — port, don't reinvent), prose dark-mode rules,
  scrollbar. Flat only: no glass, gradients, lifts, coloured shadows.
- Build to `brand/static/brand/css/app.css`; commit `package-lock.json`.
- Delete nothing yet (templates still reference old sheets until lanes run).

### Phase 2 — Template lanes (parallel workers, isolated worktrees)

Common transforms (scripted where safe, hand-checked after):

- Remove Tailwind CDN `<script>` + following inline `tailwind.config` block.
- Stylesheet links: `redesign.css|styles2.css|header-styles.css|panel-light.css`
  → single `brand/css/app.css` (keep `toast.css`, `chat-assistant.css`,
  `library.css` links). Templates that load no sheet (donate, faq, privacy,
  terms, project_detail…) gain the `app.css` link via their existing
  header include or head.
- `btn-glass-blue|btn-premium-primary → btn-primary`;
  `btn-glass-white|btn-premium-secondary → btn-secondary`;
  `glass-card|glass-panel|clean-card → flat-card`; drop `text-gradient` class.
- `rounded-3xl → rounded-xl`, `rounded-2xl → rounded-lg` (images/cards);
  `shadow-2xl|shadow-xl|shadow-lg → shadow-sm`.
- Strip decorative rules from per-template `<style>` blocks: radial/linear
  gradient backgrounds, glow box-shadows, gradient-text rules, blur blobs
  (also delete decorative `<div>`s whose classes are gradient + blur +
  pointer-events-none). Keep functional CSS (layout, table, print, JS hooks).
- Icons: remove decorative FontAwesome `<i>` from eyebrows/labels; keep
  functional icons (nav chevrons, arrows, status, form affordances).

Lane A — **Homepage** (`brand/templates/brand/index.html` only):
hero rebuilt per spec §3 (no pulse badge, floating cards, fake metrics, mask
fade); left-aligned section headers; story-tab quote box flattened (keep JS
behaviour); remove inline `<style>` decorative block.

Lane B — **Public pages**: `about, products, projects, project_detail,
careers, partnerships, research, solutions, contacts, faq, donate, blog,
blog_detail, privacy, terms, login, signup, registration/login, 403,
auth/password_reset_*` (+ `header.html`/`footer.html` inline-style cleanup).
Per-page glow `<style>`s and gradient H1 spans removed per common transforms;
products page keeps its `--accent/--fill/--glow` variable system (functional).

Lane C — **Admin & staff areas**: `admin_base.html`, `admin_panel.html`,
`admin/_*.html`, `admin_partnership(s).html`, `admin_site_content.html`,
`brand/static/brand/js/admin/*.js`, `editorial/dashboard.html`,
`knowledge_base/templates/**` + `library.css` audit,
`staff/templates/**`, `appointments/templates/**`.
Token-driven text/surfaces: `text-white → text-primaryText` except on filled
buttons (same element carries a `bg-brand*|bg-blue-*|bg-emerald-*|bg-red-*|
bg-green-*|from-*` class); hardcoded dark hex surfaces (`bg-[#0A101D]` etc.)
→ `bg-surface`; dark chip palettes (`bg-emerald-950/40 text-emerald-300` …)
→ token tints (`bg-brandWarm/10 text-brandWarm border-brandWarm/30` style).
Editorial dashboard private palette → shared tokens.

### Phase 3 — Integration (parent)

- Apply lane patches; `npm run build` in `frontend/`; verify rebuild is stable.
- Delete `redesign.css`, `styles2.css`, `header-styles.css`, `panel-light.css`,
  `js/componentss.js`, `js/magic.js` (reference-check first).
- Grep audits per spec §4 (CDN, configs, old classes, old sheets, `!important`).
- `python manage.py test brand` (+ apps whose templates changed:
  knowledge_base, editorial if tests exist); runserver smoke of all public
  URLs + `/admin-panel/` + `/library/` (login required → expect redirect/200
  as appropriate), light & dark HTML includes `app.css`.
- Update `CHANGELOG.md` [Unreleased], `README.md` (frontend build instructions),
  `docs/ROADMAP.md` (new milestone, close Milestone 11's deferred item).
- Commit: `feat(ui): [frontend rebuild] compiled Tailwind, flat design system, de-vibecode public+admin` (no task # was supplied).

## Risks / notes

- Classes constructed at runtime by JS string interpolation would be missed by
  the content scan — audit showed none for colour utilities (only full class
  literals inside template strings); content includes static JS regardless.
- DB-driven classes: product accent already uses CSS variables (Milestone:
  showcase single-source); FontAwesome icon classes come from SiteContent JSON
  and are not Tailwind — unaffected.
- `text-white` contextual replacement is line-scoped; reviewer lane re-greps
  admin for leftovers and checks filled-button exceptions manually.
- Production uses the committed `app.css`; `Dockerfile` unchanged (no Node at
  runtime). Rebuild instruction goes in README; a freshness check is
  `npm run build && git diff --exit-code …/app.css`.
