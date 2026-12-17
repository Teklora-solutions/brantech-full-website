/**
 * Tailwind config — frontend rebuild Phase 1 (compiled build, replaces the
 * per-template Tailwind Play CDN configs).
 *
 * Design contract: docs/specs/2026-12-12-frontend-rebuild-de-vibecode-spec.md §2.
 *
 * Colours are CSS-variable tokens wrapped in
 *   color-mix(in srgb, var(--x) calc(<alpha-value> * 100%), transparent)
 * so opacity modifiers work in the compiled build (bg-brandBlue/10,
 * border-brandBlue/20, ...). A bare var(--x) cannot take an alpha modifier.
 * Colour keys cover every name existing templates/JS use:
 *   background, surface, cardSubtle, primaryText, secondaryText, tertiaryText,
 *   brandBlue, brandWarm, borderLight   (site templates + index.html config)
 *   brand.blue, brand.green             (admin_base.html config -> bg-brand-blue ...)
 *   dark.bg, dark.card, dark.border     (admin_base.html config -> bg-dark-card,
 *                                        border-dark-border used by admin JS)
 * `tertiaryText` is included for completeness against the token table (§2.2);
 * no template uses it yet.
 */
const themed = (variable) =>
  `color-mix(in srgb, var(${variable}) calc(<alpha-value> * 100%), transparent)`;

const interStack = [
  'Inter',
  'ui-sans-serif',
  'system-ui',
  '-apple-system',
  'Segoe UI',
  'sans-serif',
];

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  // Paths are relative to this frontend/ directory.
  // The direct-children patterns are listed alongside the ** ones so files
  // sitting directly in templates/ (e.g. 403.html) are scanned even where a
  // glob engine treats `**/` as requiring a subdirectory.
  content: [
    '../*/templates/*.html',
    '../*/templates/**/*.html',
    '../brand/static/brand/js/*.js',
    '../brand/static/brand/js/**/*.js',
    '../knowledge_base/static/**/*.js',
  ],
  // Custom @layer components are tree-shaken when no template uses them
  // yet; safelist the design-system components so they ship in the
  // committed app.css from Phase 1 (templates adopt them in Phase 2).
  // The panel form-control utilities below are referenced from Python
  // (brand/forms.py PANEL_INPUT_CLASS / PANEL_FILE_CLASS /
  // PANEL_CHECKBOX_CLASS); Tailwind does not scan .py files, so any of
  // their classes no template happens to use must be listed here.
  safelist: [
    'btn-primary', 'btn-secondary', 'flat-card', 'eyebrow',
    'focus:ring-sky-500/20',
    'file:bg-black/5', 'dark:file:bg-white/10',
    'hover:file:bg-black/10', 'dark:hover:file:bg-white/20',
    'accent-sky-500',
    'dark:[color-scheme:dark]',
  ],
  theme: {
    extend: {
      colors: {
        background: themed('--bg-primary'),
        surface: themed('--bg-card'),
        cardSubtle: themed('--bg-card-subtle'),
        primaryText: themed('--text-primary'),
        secondaryText: themed('--text-secondary'),
        tertiaryText: themed('--text-tertiary'),
        brandBlue: themed('--brand-blue'),
        brandWarm: themed('--brand-warm'),
        borderLight: themed('--border-color'),
        brand: {
          blue: themed('--brand-blue'),
          green: themed('--brand-warm'),
        },
        dark: {
          bg: themed('--bg-primary'),
          card: themed('--bg-card'),
          border: themed('--border-color'),
        },
      },
      fontFamily: {
        // Inter only (previous display font removed, spec §2.3); `font-heading` and
        // `font-inter` utilities are kept mapped to Inter so existing
        // classes keep working.
        sans: interStack,
        heading: interStack,
        inter: interStack,
        mono: [
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
      letterSpacing: {
        tightest: '-.06em',
      },
    },
  },
  plugins: [],
};
