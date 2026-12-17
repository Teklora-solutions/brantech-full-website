# 🗺️ Teklora Platform Roadmap

This document serves as the high-level roadmap and strategic milestone tracker for Teklora Solutions Ltd. It aligns repository development with the platform's internal task pipeline (`/admin-panel/?section=tasks`).

---

## 🎯 Active & Upcoming Milestones

### 🚀 Milestone 1: Staff Onboarding & Capability Profile Matrix *(Completed)*
- [x] **Technical / Coding Capabilities Matrix**:
  - [x] Add coding capabilities schema (languages, frameworks, primary role, GitHub handle) to `StaffProfile`.
  - [x] Support primary programming languages, frameworks, and skill bio in profile API and admin view.
- [x] **WhatsApp Communication Setup**:
  - [x] Integrate WhatsApp number collection in onboarding flow with E.164 sanitization & validation (`phone.py`).
  - [x] Add quick-action WhatsApp button to Staff directory in Admin panel (`wa.me` integration).
- [x] **Interactive Onboarding UI**:
  - [x] Onboarding redirect (`/staff/onboarding/`) for staff accounts.
  - [x] Capability selection pill-selector and comprehensive profile completion form.

---

### 🧠 Milestone 2: Unified Agent Harness & Editorial Intelligence *(Completed)*
- [x] **Unified Model Harness**:
  - [x] Centralize model execution, routing, and provider abstraction into `ai_workflows/harness/` (`docs/specs/2026-09-21-unified-agent-harness-design.md`).
  - [x] Multi-provider configuration supporting Gemini, Anthropic, OpenAI, DeepSeek, OpenRouter, and Codex.
  - [x] Unified exponential backoff, rate-limit retry policies, and automated admin failure alerts (`alerts.py`).
  - [x] Newsroom agent migration across 6 core editorial/research agents removing isolated model clients and fallbacks.
  - [x] Consolidate the seven per-agent pipeline apps into domain packages inside `editorial/` (`docs/plans/2026-10-16-editorial-consolidation-plan.md`).
- [x] **Persistent Semantic Knowledge Base & Memory**:
  - [x] Single-corpus semantic memory with per-vector model provenance (`memory.py`).
  - [x] Scored re-embedding on model switch with vector indexing.
  - [x] Token usage accounting, pricing catalog (`pricing.toml`), and budget tracking (`usage.py`).

---

### 💻 Milestone 3: GitHub Manager & Developer Portal *(In Progress)*
- [ ] **GitHub Admin Panel Integration** (Unified into `/admin-panel/?section=projects`):
  - [x] Live repository management dashboard with search, filtering, and project conversion.
  - [x] Background sync, commit counts tracking, and interactive README markdown inspector (`brand/github_service.py`).
  - [x] Persistent database snapshots for GitHub metadata, account details, README/commits and document audits, with background refresh, revision/hash reuse and rate-limit backoff (`docs/specs/2026-10-28-github-database-cache-spec.md`).
  - [x] Repository document standard: README, CHANGELOG, ROADMAP and LICENSE checked per repository, with an alert and a Documents tab (`docs/specs/2026-10-20-repo-docs-standard-spec.md`).
  - [x] Automatically turn missing or invalid required documents into assignable documentation repair tasks in Project backlog, with deduplication and review on resolution (`docs/specs/2026-10-28-documentation-repair-backlog-spec.md`).
  - [x] Standardize canonical Teklora proprietary license across repositories and resolve repository audit backlog (`[Task #50]`).
  - [x] Show whether the GitHub key is a personal account or an organisation.
  - [x] Import roadmap leaf items automatically from GitHub-synced projects into a separate unassigned backlog with project filters and manager-led assignment (`docs/specs/2026-10-28-roadmap-backlog-spec.md`).
  - [x] Link task commits and submit closing commits or merged task branches for review through polling and an optional signed webhook; show project import status and task commit details in Admin Tasks (`docs/specs/2026-10-28-github-task-automation-spec.md`).
  - [x] **Developer Skill, MCP Server & Agent Setup Link**:
    - [x] Staff Developer API Keys (`DeveloperApiKey` model, key generation, prefixing, revocation, and DRF authentication).
    - [x] Teklora Admin Developer & Agents workspace (`/admin-panel/?section=developer`) with 1-click agent setup link.
    - [x] Agent setup instruction endpoint (`/developer/setup/`) serving tailored markdown setup instructions for autonomous agents.
    - [x] Zero-dependency Teklora Developer MCP Server (`brandtechsolution/scripts/teklora_mcp.py`) exposing task management, profile, repos, and knowledge base search.
    - [x] Bounded MCP TCP address fallback for broken IPv6 connectivity, preserving IPv4 fallback and TLS verification with transport regression coverage.
    - [x] Teklora Developer Skill (`skills/teklora-developer/SKILL.md`) codifying architecture standards, task ladder, git conventions, and file maintenance contract.
  - [x] Staff GitHub repository discovery: scan and import accessible repositories from configured staff GitHub profiles (`brand/github_service.py`, `test_github.py`).
  - [ ] Automated PR status linking with Teklora Admin Tasks.
- [ ] **Client Project Delivery Hub**:
  - [ ] Client-facing milestone tracking and deliverable inspection.

---

### 💼 Milestone 4: Careers Page & Admin Management System *(Completed)*
- [x] **Job Openings Schema & Data Architecture**:
  - [x] Canonical `Career` database model with title, location, employment type, description, document attachments, and application email (`brand/models.py`).
  - [x] Django admin registration (`CareerAdmin` in `brand/admin.py`) with search, status filters, and `ManageStaffAdminMixin` permissions.
- [x] **Teklora Admin Careers Management Hub** (`/admin-panel/partnerships/?tab=jobs`):
  - [x] Dedicated "Job openings" workspace in the themed Partnerships & People admin panel.
  - [x] Role listing with Open/Closed badges, one-click Close / Reopen actions, and creation/editing modal (`CareerForm`).
- [x] **Dynamic Public Careers Experience** (`/careers/`):
  - [x] Live database querying in `brand/views.py` (`Career.objects.filter(status=Career.STATUS_OPEN)`) replacing static positions in `brand/careers.html`.
  - [x] Position cards with role details, document download links, and pre-filled email application triggers with `JOB-<id>` reference subjects.
  - [x] Empty state fallback with general resume submission prompt when no roles are open.
- [x] **Closing roles, tracks and partners**:
  - [x] Close / Reopen for jobs and tracks, Hide / Show for partners in the panel; closed roles leave `/careers/`.
  - [x] Automated applications-closed reply engine (`messaging/autoreply.py`) with SPF validation, rate limiting, and role reference identification for late applicants.

---

### 🤝 Milestone 5: Dedicated Partnerships & CSR Platform *(Completed)*
- [x] **Standalone Partnerships & CSR Hub** (`/partnerships/`):
  - [x] Dedicated route and template (`partnerships.html`) styled with glassmorphism and Tailwind tokens.
  - [x] 4-step collaborative framework outlining how organisations and people can partner with Teklora.
  - [x] Interactive modal application form with prefilled track metadata and WhatsApp direct liaison.
- [x] **Embedded CSR Ecosystem**:
  - [x] Dedicated Corporate Social Responsibility mandate: touching the lives of vulnerable children (orphanages, rescue shelters, digital literacy), and ministries spreading the Gospel of Jesus Christ (churches, evangelism, congregation tech).
  - [x] EduShare Zero-Rating Alliance: Public campaign inviting telcos (Safaricom, Airtel, MTN) and educational donors to partner with Teklora to sponsor student bandwidth and zero-rate syllabus access across Kenya and Africa.
- [x] **Admin-Managed Partnership Pipeline**:
  - [x] `PartnershipType` and `PartnerOrganisation` database models with automatic migrations.
  - [x] Open / Closed status filtering, custom ordering, and list-editable controls.
  - [x] Direct navigation shortcuts from Teklora Admin (`admin_base.html` and `admin_site_content.html`).

---

### 📚 Milestone 6: Staff Document Library & Permission-Aware AI *(Implemented in checkout; release acceptance pending)*

Specification: [Document library](specs/2026-11-04-document-library-spec.md). Agreed ACL & retrieval contract: [Library ACL & Retrieval Contract](specs/2026-11-07-library-acl-and-retrieval-contract.md). Team allocation and separate EduShare dashboard work: [Delivery plan](plans/2026-11-04-library-and-edushare-delivery-plan.md). First-wave tasks #32–#38 and #40 are assigned in production ([register](plans/2026-11-04-first-wave-task-register.md)).

- [x] Record user-approved library decisions and propose architecture, security gates, and cross-project task packets.
- [x] Confirm administrator mapping, external-processing review policy, document/OCR scope including DOCX meeting notes (no recording ingestion/transcription), 25 MB document/scan limit, and 30-day live deletion purge policy.
- [x] Create user-approved first-wave task assignments with repository links and dependency descriptions; hold Emmanuel.
- [x] **[Task #33] Library ACL & Retrieval Foundation (`knowledge_base/library/`)**: Defined canonical contracts, deny-by-default policy engine (`LibraryPolicy`), safe retrieval adapter (`LibraryRetrievalEngine`), and test stubs (`InMemoryLibraryStore`). Enforced zero provider calls without administrator clearance, no public retrieval without publication approval, and memory isolation against generic unscoped recall (`scope=None`). All unit/integration tests passing.
- [x] Document provider terms, restricted-data classification, document-processing worker capacity and backup expiry findings before processing is enabled (`docs/specs/2026-11-07-library-acl-and-retrieval-contract.md`).

Implementation gates below are tracked in the manually issued task packets and later scope proposals, not additional imported task assignments:

- [x] Add private document/version storage, per-document sharing, and administrator-only public review with audit history (Task #34 scope; implemented in checkout on 2026-11-12, not a task-board approval).
- [x] Add bounded asynchronous document OCR/extraction, chunking, embedding, retries, and version/deletion race protection (Task #34 scope; dedicated worker and scheduled purge).
- [x] Build library browse/upload/detail UI, sharing controls, processing indicators, and administrator review queue (Tasks #35 & #40 scope; `/library/`, linked from the panel).
- [x] Exercise automated access-control, public-revocation, upload/download, worker-race and lifecycle regression gates using isolated PostgreSQL/pgvector and fake providers.
- [x] Remove the library feature toggle entirely; staff navigation, pages, processing and public-approved retrieval are always available subject to existing authorization and review policies.
- [x] Redesign the complete library UI to match the admin theme: responsive browsing/review queues, upload/progress/errors, document preview/details/sharing and administrator decisions; verify desktop/mobile/light/dark and keyboard flows in a real local browser ([spec](specs/2026-11-12-library-ui-redesign-spec.md), [execution](plans/2026-11-12-library-ui-redesign-plan.md)).
- [ ] Complete real-worker OCR, production storage/backup-retention verification and security/operational sign-off. No live task statuses changed. See [completion plan](plans/2026-11-12-library-completion-plan.md).

---

### 📎 Milestone 7: Task Deliverables & Knowledge Library Integration *(Implemented locally; release pending)*

Implementation plan: [Task document deliverables](plans/2026-11-12-task-document-deliverables-plan.md). Contract: [Submission API and access](specs/2026-11-12-task-document-deliverables-spec.md). No live task assignments/status changes or production deployment.

- [x] Record the implementation plan and implementation-time API/security specification.
- [x] Add assignment-specific submission rounds, exact document-version attachments and retained review history, with compatible task delivery requirements.
- [x] Implement explicit version-scoped reviewer access, private downloads and deletion/revocation safeguards without changing processing or publication approvals.
- [x] Integrate submission, targeted revision requests and acceptance with shared completion guards across API, MCP and GitHub/roadmap automation.
- [x] Build responsive staff submission and manager review UI in Tasks, including upload/library selection and revision history.
- [x] Verify ACLs, multi-assignee lifecycle, existing developer workflows and real-browser acceptance on isolated data.
- [ ] Controlled production migration/application/static deployment and dedicated-account smoke test.
- [ ] Optional follow-up: explicit audited manager association of shared-team code evidence and permission-checked library backlinks.

---

### 📖 Milestone 8: Private browser document readers *(Implemented locally; release pending)*

Plan: [Library previews](plans/2026-11-13-library-browser-previews-plan.md). Contract: [Private rendering](specs/2026-11-13-library-browser-previews-spec.md).

- [x] Add current-version, ACL-protected PDF/image/text previews without requiring external-processing clearance.
- [x] Convert DOCX to PDF through an isolated self-hosted LibreOffice sidecar; cache privately and purge derivatives with originals.
- [x] Keep original downloads, explicit error/fallback controls and separate extracted text. Use a full-tab PDF reader on narrow screens.
- [x] Verify access/revocation, escaping, conversion bounds/cache/purge, actual DOCX headings/tables and desktop/mobile browser flow.
- [ ] Deploy updated web/maintenance workers, static assets and document-preview sidecar; no preview-specific DB migration.

---

### 🔁 Milestone 9: Automatic embedding recovery & managed model migration *(Implemented and verified locally; release pending)*

Contract: [Embedding lifecycle](specs/2026-11-13-embedding-lifecycle-spec.md). Execution: [Implementation and verification](plans/2026-11-13-embedding-lifecycle-plan.md).

- [x] Add immutable model/dimension/protocol/backend profiles, source-hash checkpoints, durable work leases and migration records.
- [x] Implement explicit Vertex/Developer API Google adapters, model-specific input formatting and space-bound query clients without fallback.
- [x] Checkpoint extraction and vectors independently; resume failed/interrupted work with bounded backoff, provider pauses and small broker dispatch windows.
- [x] Add private administrator progress/failure controls, cost consent, preflight, background builds, pause/resume/retry/cancel and full-coverage/query/index-gated activation/rollback.
- [x] Preserve clearance/ACL/current-version checks, reject stale results and protect generic memory from library-backed/mistagged records; harden legacy CLI activation.
- [x] Verify initial offline client/lifecycle/concurrency/migration round-trip tests against isolated PostgreSQL/pgvector.
- [x] Complete final affected-app regression run and local admin browser verification: 1,032 core tests passed; all-affected-app run has one independently reproduced baseline editorial email expectation failure. Real index/cutover/rollback browser flow uses offline providers.
- [ ] Obtain deployment sign-off and address unrelated baseline repository test failures separately.
- [ ] Independently complete live Vertex 001-vs-2 evaluation; previous timed-out probe produced no measurements.
- [ ] Deploy schema/code/static assets/all workers/Beat, then explicitly request any production target. No production switch or paid corpus job performed here.

### 🏛️ Milestone 10: Product Showcase Single-Source & Hardening *(Implemented in checkout; release pending)*

Spec: [Showcase single-source](specs/2026-12-11-showcase-single-source-spec.md). Plan: [Implementation](plans/2026-12-11-showcase-single-source-plan.md).

- [x] Homepage flagship renders from the `Project` row (`SiteContent.flagship_project`); `brand.0025` copies the old `flagship_*` copy (Problem/Solution as `ProjectNote`s) and `0026` drops the duplicated columns.
- [x] Remove the unused `Project.featured` flag from model, API, admin UI, and detail badge; `showcase`/`phase` are the only curation mechanism.
- [x] `/products/` theming via per-card CSS variables + `color-mix()` instead of DB-driven Tailwind arbitrary classes that only the Play CDN JIT rendered.
- [x] `/projects/` grid: consume paginated list, escape all API interpolations (`escapeHtml`/`safeUrl`), render server-sanitised `readme_html` instead of client-side `marked.parse()`.
- [x] Tests: showcase + site-content suites green (45 tests); full `brand` suite shows only the 30 pre-existing stale-test failures verified against clean `master`.
- [x] GitHub hub classifies organisation-owned repos as `organization` (18 of 20 visible to the token) with its own stat/filter/badge, instead of `collaborator`; local catalogue refreshed and verified.
- [x] Deploy `brand.0024`–`0026` and verify `/`, `/products/`, `/projects/` in production (2026-12-11: pre-deploy `pg_dump` backup taken, migrations applied by the web entrypoint, all three pages 200 with flagship/theming markers verified inside the web container).

### 📱 Milestone 11: Mobile Friendliness (public site + admin) *(Implemented in checkout; release pending)*

Spec: [Mobile friendliness](specs/2026-12-11-mobile-friendliness-spec.md). Plan: [Implementation](plans/2026-12-11-mobile-friendliness-plan.md). Tailwind compiled build deliberately deferred to its own milestone — executed as Milestone 12 below.

- [x] CSS guards: `overflow-x: clip`, global `prefers-reduced-motion`, 16px mobile form controls (iOS zoom), 44px nav/toggle targets; inline snippet on the five templates without `redesign.css`.
- [x] Media weight: hero/screenshots to WebP (`brand.0027` path rewrite), logo recompressed, ~28MB unreferenced JPGs removed after prod-DB reference check, lazy/below-fold images, `preload="none"` media.
- [x] 44px sector/filter tabs; microtype 10px→11px / 11px→12px on public templates; Three.js hero pauses off-screen/hidden/reduced-motion.
- [x] Admin inputs at `text-base sm:text-sm`; `brand.test_mobile` guards added (55 tests green across mobile/showcase/site-content suites).
- [x] Deploy `brand.0027` and spot-check `/`, `/about/`, `/products/` in production (2026-12-11: pg_dump backup taken, 0027 applied by entrypoint, DB paths verified as `.webp`, all pages 200 with lazy/preload markers). Real-device viewport pass still recommended at next site visit.

---

### 🎨 Milestone 12: Frontend Rebuild & De-Vibecode (public site + admin) *(Implemented in checkout; release pending)*

Spec: [Frontend rebuild](specs/2026-12-12-frontend-rebuild-de-vibecode-spec.md). Plan: [Implementation](plans/2026-12-12-frontend-rebuild-de-vibecode-plan.md). Branch `feat/ui-frontend-rebuild`.

- [x] Compiled Tailwind 3.4 + PostCSS build in `brandtechsolution/frontend/` (content scans all templates + static JS); built `app.css` committed — Docker/WhiteNoise need no Node. Tailwind Play CDN and every inline `tailwind.config` removed (28 templates).
- [x] Single token design system (`frontend/src/app.css`): neutral surfaces, one indigo accent (same family light/dark), flat `.btn-primary`/`.btn-secondary`/`.flat-card`/`.eyebrow`, Inter only; Milestone 11 mobile guards ported (1 `!important` total).
- [x] De-vibecode pass: fake hero metrics/floating glass cards, per-page gradient glows, gradient-text H1s, glassmorphism, pill+lift buttons and dark-only admin palette removed across public pages, admin panel/partials/JS, editorial dashboard, library, staff and appointments templates.
- [x] Deleted `redesign.css`, `styles2.css`, `header-styles.css`, `panel-light.css`, dead `componentss.js`/`magic.js`; `brand.test_mobile` repointed to `app.css`.
- [x] Verification: `npm run build` byte-stable; staff+appointments+knowledge_base suites 392 OK; full `brand` suite unchanged (361 tests, only the 30 pre-existing stale failures — API auth, blog-status capability, DB indexes, query-count; none template-related); live smoke: all 16 public URLs 200 with `app.css`, `/admin-panel/` + `/library/` redirect to login.
- [x] Repaired the 30 pre-existing stale `brand` tests (rewrote DRF-era API tests for the capability-gated JSON views, fixed the `manage_blog`-could-publish bug they exposed in `/api/posts/` create/update, replaced deleted-endpoint and removed-index assertions, relaxed exact query counts to bounds): `python manage.py test brand` 369 tests OK.
- [x] Deploy and spot-check light/dark in production (2026-12-17: pre-deploy `pg_dump` backup `backups/pre-ui-rebuild-deploy-2026-12-17-1511.sql`, `origin`/`fork` `master` at `88c741e`, entrypoint applied `brand.0028`–`0030`, 239 static files collected, all 16 public URLs + `/llms.txt` + `app.css` 200 in the web container and on https://teklora.co.ke; `app.css` rebuilt byte-stable with `lg:pb-12` and without the stale `min-h-[80vh]`; public `/api/projects/` carries no GitHub/README fields). Rebuild `app.css` (`npm run build` in `brandtechsolution/frontend/`) after any future template class change.

---

## ✅ Completed Milestones

- [x] **Statutory Compliance & Legal Engine**: KDPA 2019 & GDPR compliant Privacy Policy and Terms of Service.
- [x] **Multi-Team Real-Time Email Broadcast**: Instant email alerts to all engineering inboxes for incoming client inquiries.
- [x] **Mail Attachments**: Staff can attach files to new mail and replies, and files received by email are kept and downloadable by whoever can read the conversation.
- [x] **Mail forwarding**: Forward any readable message, with a note and a choice of its attachments, from your own or a shared mailbox.
- [x] **Custom staff groups**: Create groups in the panel with capabilities, shared mailboxes and members, and invite people straight into them. Shared mailboxes are created in the panel instead of a hardcoded list.
- [x] **Capability-based mail access**: `view_inbox`, `handle_inquiries`, `view_all_mail` and `receive_inquiry_emails` decide who reads shared mail, replies, oversees personal mailboxes and is emailed inquiries.
- [x] **Staff & Role-Based Access Control**: Granular capability system with immutable audit logging.
- [x] **Staff Roster with Access Levels**: Derived Owner / Administrator / Member / No access levels, search and filters, and an editor that previews what a role combination grants.
- [x] **Partnerships & People in the Panel**: Partnership tracks, partners and job openings are managed from a themed panel page instead of Django admin.
- [x] **Staff Scope in Onboarding**: Staff pick the area of the business they work in (Marketing, Sales, Operations and others) at onboarding and can edit it, with their other details, from the dashboard profile.
- [x] **Multi-Assignee Task Board**: Status ladder (`Open` → `In Review` → `Done`) with per-assignee completion tracking.
- [x] **Cloudflare Tunnel & Dockerization**: Production-ready containerized deployment configuration.
