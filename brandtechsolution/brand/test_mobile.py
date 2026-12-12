"""Mobile-friendliness guards (2026-12-11; stylesheet moved to the
compiled app.css in the 2026-12-12 frontend rebuild).

These pin the cheap regressions: a page losing its viewport meta, the
CSS overflow/reduced-motion/input guards disappearing from app.css,
below-fold images losing lazy loading again, or the About media going
back to eager preload.
"""
from pathlib import Path

from django.contrib.staticfiles import finders
from django.test import TestCase


def _css_text():
    path = finders.find('brand/css/app.css')
    return Path(path).read_text()


def _template(name):
    path = Path(__file__).parent / 'templates' / 'brand' / name
    return path.read_text()


class MobileGuardCssTests(TestCase):
    def test_overflow_is_clipped_not_hidden(self):
        css = _css_text()
        # clip (not just hidden) keeps position:sticky working while
        # still preventing sideways scroll from decorative absolutes.
        self.assertIn('overflow-x: clip', css)

    def test_reduced_motion_is_honoured(self):
        self.assertIn('@media (prefers-reduced-motion: reduce)', _css_text())

    def test_form_controls_are_16px_on_small_screens(self):
        # iOS Safari zooms on focus below 16px; the guard covers public
        # and admin (incl. JS-injected) fields in one place.
        css = _css_text()
        self.assertIn('@media (max-width: 1024px)', css)
        self.assertIn('font-size: 16px !important', css)

    def test_mobile_nav_targets_are_44px(self):
        css = _css_text()
        self.assertIn('min-height: 44px', css)
        self.assertIn('width: 44px', css)  # theme toggle


class MobileTemplateTests(TestCase):
    def test_public_pages_carry_a_viewport_meta(self):
        for url in ['/', '/products/', '/projects/', '/solutions/',
                    '/about/', '/contacts/', '/partnerships/', '/blog/']:
            with self.subTest(url=url):
                html = self.client.get(url).content.decode()
                self.assertIn('name="viewport"', html)

    def test_former_inline_guard_pages_load_app_css(self):
        # These five templates used to carry the overflow/motion guards
        # inline because they loaded no shared stylesheet; since the
        # frontend rebuild every one of them loads app.css instead.
        for name in ['donate.html', 'faq.html', 'privacy.html', 'terms.html',
                     'project_detail.html']:
            with self.subTest(template=name):
                html = _template(name)
                self.assertIn('brand/css/app.css', html)

    def test_below_fold_images_are_lazy(self):
        self.assertIn('loading="lazy"', _template('about.html'))
        self.assertIn('loading="lazy"', _template('research.html'))
        self.assertIn('loading="lazy"', _template('products.html'))
        self.assertIn('loading="lazy"', _template('index.html'))

    def test_about_media_does_not_preload_eagerly(self):
        html = _template('about.html')
        self.assertIn('<audio id="storyAudio" controls preload="none"', html)
        self.assertIn('<video controls preload="none"', html)

    def test_filter_tabs_are_44px_targets(self):
        self.assertIn('min-h-[44px]', _template('solutions.html'))
        self.assertIn('min-h-[44px]', _template('products.html'))

    def test_projects_hero_pauses_when_off_screen(self):
        html = _template('projects.html')
        self.assertIn('IntersectionObserver', html)
        self.assertIn('prefers-reduced-motion', html)
