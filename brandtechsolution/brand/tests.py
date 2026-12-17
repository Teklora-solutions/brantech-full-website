from django.test import TestCase, Client
from django.contrib.auth.models import Permission, User
from django.urls import reverse
from django.db import connection
from django.test.utils import CaptureQueriesContext
from brand.models import BlogPost, Project
from staff.tests.helpers import onboarded
from datetime import datetime
import json
import uuid


def staff_with(*codenames):
    """A staff user holding exactly the given staff.<codename> capabilities."""
    user = User.objects.create_user(
        username='staff_' + uuid.uuid4().hex[:12],
        password='p',
        is_staff=True,
    )
    if codenames:
        user.user_permissions.add(
            *Permission.objects.filter(
                codename__in=codenames, content_type__app_label='staff'
            )
        )
    return User.objects.get(pk=user.pk)


class PerformanceOptimizationTests(TestCase):
    """Performance regression checks for the hot public endpoints.

    Query counts are upper bounds: the point is that a change does not start
    issuing per-row queries, not that an unrelated extra SiteContent lookup
    breaks the suite.
    """

    def setUp(self):
        """Set up test data"""
        self.client = Client()

        # Create test user
        self.user = User.objects.create_user(
            username='testuser@example.com',
            email='testuser@example.com',
            password='testpass123',
            first_name='Test',
            last_name='User'
        )

        # Create test blog posts - published, so the anonymous API lists them
        for i in range(5):
            BlogPost.objects.create(
                title=f'Test Post {i}',
                excerpt=f'Excerpt for post {i}',
                content=f'Content for test post {i}',
                category='Technology',
                tags='python,django,web',
                featured=(i % 2 == 0),
                status='published',
            )

        # Create test projects
        for i in range(3):
            Project.objects.create(
                title=f'Test Project {i}',
                short_description=f'Short description {i}',
                description=f'Full description for project {i}',
            )

    def test_blog_post_list_query_optimization(self):
        """Test that BlogPost list endpoint uses optimized queries"""
        # One COUNT for pagination + one SELECT for the page of posts.
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get('/api/posts/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertEqual(len(data['results']), 5)
        self.assertLessEqual(len(queries), 3)

    def test_project_list_query_optimization(self):
        """Test that Project list endpoint uses optimized queries"""
        # COUNT + SELECT + one prefetch per child collection (gallery,
        # features, notes) - no per-project queries.
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get('/api/projects/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        # Migrations seed the showcase products as Project rows, so assert on
        # our three rather than on the absolute count.
        titles = [p['title'] for p in data['results']]
        for i in range(3):
            self.assertIn(f'Test Project {i}', titles)
        self.assertLessEqual(len(queries), 6)

    def test_login_view_optimized_queries(self):
        """Test that login view uses a bounded number of database queries"""
        with CaptureQueriesContext(connection) as queries:
            response = self.client.post('/login/', {
                'email': 'testuser@example.com',
                'password': 'testpass123'
            })
        self.assertEqual(response.status_code, 302)  # Redirect on success
        self.assertLessEqual(len(queries), 13)

    def test_signup_view_optimized_queries(self):
        """Test that signup view checks the existing account without extra work"""
        with CaptureQueriesContext(connection) as queries:
            response = self.client.post('/signup/', {
                'firstName': 'New',
                'lastName': 'User',
                'email': 'testuser@example.com',
                'password': 'newpass123',
                'confirmPassword': 'newpass123'
            })
        self.assertEqual(response.status_code, 200)  # Stays on page with error
        # One SELECT for the existing account + the SiteContent row the page renders.
        self.assertLessEqual(len(queries), 4)

    def test_blog_post_api_response_structure(self):
        """Test that blog post API returns correct data structure"""
        response = self.client.get('/api/posts/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        first_post = data['results'][0]
        required_fields = ['id', 'slug', 'title', 'category', 'excerpt', 'content',
                           'tags', 'featured', 'status', 'view_count',
                           'created_at', 'image']
        for field in required_fields:
            self.assertIn(field, first_post)
    
    def test_project_api_response_structure(self):
        """Test that project API returns correct data structure"""
        response = self.client.get('/api/projects/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)

        # The list endpoint is paginated: {results, pagination}.
        results = data['results'] if isinstance(data, dict) else data
        # Check first project has all required fields
        if results:
            first_project = results[0]
            required_fields = ['id', 'title', 'short_description', 'description',
                             'project_url', 'github_url', 'image']
            for field in required_fields:
                self.assertIn(field, first_project)
    
    def test_increment_view_uses_update_fields(self):
        """Opening a published post bumps view_count without a full save"""
        post = BlogPost.objects.filter(status='published').first()
        initial_count = post.view_count

        response = self.client.get(f'/blog/{post.slug}/')
        self.assertEqual(response.status_code, 200)

        post.refresh_from_db()
        self.assertEqual(post.view_count, initial_count + 1)


class DatabaseIndexTests(TestCase):
    """Indexes that actually exist today.

    Migrations brand.0006 / brand.0008 added then removed the performance
    indexes on BlogPost / Project, and appointments.0005 / appointments.0006
    did the same for Appointment - so the old index-name assertions were
    stale. The filter paths that remain use field-level db_index.
    """

    def test_blogpost_status_is_indexed(self):
        # Every public blog query filters status='published'.
        self.assertTrue(BlogPost._meta.get_field('status').db_index)


from django.core.files.uploadedfile import SimpleUploadedFile
from .models import BlogPost, Project, Event
import json


class BlogPostModelTest(TestCase):
    """Test BlogPost model"""
    
    def setUp(self):
        self.post = BlogPost.objects.create(
            title="Test Blog Post",
            excerpt="This is a test excerpt",
            content="This is the full content of the test blog post.",
            category="Technology",
            tags="django, python, web",
            featured=True
        )
    
    def test_blog_post_creation(self):
        """Test that a blog post can be created"""
        self.assertEqual(self.post.title, "Test Blog Post")
        self.assertEqual(self.post.category, "Technology")
        self.assertTrue(self.post.featured)
    
    def test_blog_post_str(self):
        """Test blog post string representation"""
        self.assertEqual(str(self.post), "Test Blog Post")
    
    def test_get_tags_list(self):
        """Test tag parsing"""
        tags = self.post.get_tags_list()
        self.assertEqual(len(tags), 3)
        self.assertIn("django", tags)
        self.assertIn("python", tags)
        self.assertIn("web", tags)
    
    def test_blog_post_ordering(self):
        """Test that posts are ordered by created_at descending"""
        post2 = BlogPost.objects.create(
            title="Second Post",
            excerpt="Second excerpt",
            content="Second content"
        )
        posts = list(BlogPost.objects.all())
        # Newest first
        self.assertEqual(posts[0].title, "Second Post")
        self.assertEqual(posts[1].title, "Test Blog Post")


class ProjectModelTest(TestCase):
    """Test Project model"""
    
    def setUp(self):
        self.project = Project.objects.create(
            title="Test Project",
            description="Full project description",
            project_url="https://example.com",
            github_url="https://github.com/example",
        )

    def test_project_creation(self):
        """Test that a project can be created"""
        self.assertEqual(self.project.title, "Test Project")
        self.assertEqual(self.project.description, "Full project description")
        self.assertEqual(self.project.project_url, "https://example.com")

    def test_project_str(self):
        """Test project string representation"""
        self.assertEqual(str(self.project), "Test Project")


class EventModelTest(TestCase):
    """Test Event model"""
    
    def setUp(self):
        from django.utils import timezone
        from datetime import timedelta
        
        self.event = Event.objects.create(
            title="Test Event",
            description="Event description",
            event_type="webinar",
            date=timezone.now() + timedelta(days=7),
            location="Online",
            is_online=True
        )
    
    def test_event_creation(self):
        """Test that an event can be created"""
        self.assertEqual(self.event.title, "Test Event")
        self.assertEqual(self.event.event_type, "webinar")
        self.assertTrue(self.event.is_online)


class BrandViewsTest(TestCase):
    """Test brand app views"""
    
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='testpass123'
        )
        self.admin_user = User.objects.create_user(
            username='admin',
            email='admin@example.com',
            password='adminpass123',
            is_staff=True,
            is_superuser=True
        )
        onboarded(self.admin_user)
    
    def test_index_view(self):
        """Test home page view"""
        response = self.client.get(reverse('index'))
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, 'brand/index.html')
    
    def test_about_view(self):
        """Test about page view"""
        response = self.client.get(reverse('about'))
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, 'brand/about.html')
    
    def test_blog_view(self):
        """Test blog page view"""
        response = self.client.get(reverse('blog'))
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, 'brand/blog.html')
    
    def test_projects_view(self):
        """Test projects page view - public, also fine when logged in"""
        response = self.client.get(reverse('projects'))
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, 'brand/projects.html')

        self.client.login(username='testuser', password='testpass123')
        response = self.client.get(reverse('projects'))
        self.assertEqual(response.status_code, 200)
    
    def test_faq_view(self):
        """Test FAQ page view"""
        response = self.client.get(reverse('faq'))
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, 'brand/faq.html')
    
    def test_contacts_view(self):
        """Test contacts page view"""
        response = self.client.get(reverse('contacts'))
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, 'brand/contacts.html')
    
    def test_admin_panel_requires_login(self):
        """Test that admin panel requires authentication"""
        response = self.client.get(reverse('admin-panel'))
        self.assertEqual(response.status_code, 302)  # Redirect to login
    
    def test_admin_panel_requires_staff(self):
        """Test that admin panel requires staff status"""
        self.client.login(username='testuser', password='testpass123')
        response = self.client.get(reverse('admin-panel'))
        self.assertEqual(response.status_code, 302)  # Redirect to login (not staff)
    
    def test_admin_panel_access(self):
        """Test that staff can access admin panel"""
        self.client.login(username='admin', password='adminpass123')
        response = self.client.get(reverse('admin-panel'))
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, 'brand/admin_panel.html')
    
    def test_signup_view_get(self):
        """Test signup page GET request"""
        response = self.client.get(reverse('signup'))
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, 'brand/signup.html')
    
    def test_signup_view_post_success(self):
        """Test successful user signup"""
        response = self.client.post(reverse('signup'), {
            'firstName': 'John',
            'lastName': 'Doe',
            'email': 'john@example.com',
            'password': 'securepass123',
            'confirmPassword': 'securepass123'
        })
        self.assertEqual(response.status_code, 302)  # Redirect after success
        user = User.objects.get(email='john@example.com')
        # Sign-up is closed: the account waits, deactivated, for an invitation.
        self.assertFalse(user.is_active)
        self.assertFalse(user.is_staff)

        response = self.client.post(reverse('login'), {
            'email': 'john@example.com', 'password': 'securepass123',
        })
        self.assertContains(response, 'not active yet')
        self.assertNotIn('_auth_user_id', self.client.session)

    def test_deactivated_staff_login_gets_generic_message(self):
        """A deactivated staff account's password is not confirmed at login."""
        User.objects.create_user(
            username='former', email='former@example.com', password='oldpass123',
            is_staff=True, is_active=False,
        )
        response = self.client.post(reverse('login'), {
            'email': 'former@example.com', 'password': 'oldpass123',
        })
        self.assertNotContains(response, 'not active yet')
        self.assertContains(response, 'Invalid email/username or password.')

    def test_signup_view_post_password_mismatch(self):
        """Test signup with mismatched passwords"""
        response = self.client.post(reverse('signup'), {
            'firstName': 'John',
            'lastName': 'Doe',
            'email': 'john@example.com',
            'password': 'securepass123',
            'confirmPassword': 'differentpass'
        })
        self.assertEqual(response.status_code, 200)
        self.assertFalse(User.objects.filter(email='john@example.com').exists())
    
    def test_login_view_get(self):
        """Test login page GET request"""
        response = self.client.get(reverse('login'))
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, 'brand/login.html')
    
    def test_login_view_post_success(self):
        """Test successful login"""
        # The login view uses email as username
        # User was created with username='testuser' and email='test@example.com'
        # So we need to use 'testuser' as the email field (which is used as username)
        response = self.client.post(reverse('login'), {
            'email': 'testuser',  # Use username since email field is used as username
            'password': 'testpass123'
        })
        # Should redirect on success
        self.assertEqual(response.status_code, 302)  # Redirect after login
    
    def test_login_view_post_failure(self):
        """Test failed login"""
        response = self.client.post(reverse('login'), {
            'email': 'test@example.com',
            'password': 'wrongpassword'
        })
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.wsgi_request.user.is_authenticated)
    
    def test_logout_view(self):
        """Test logout"""
        self.client.login(username='testuser', password='testpass123')
        response = self.client.get(reverse('logout'))
        self.assertEqual(response.status_code, 302)  # Redirect after logout


class BrandAPITest(TestCase):
    """Brand API endpoints: capability gates and public payloads.

    These are plain Django JSON views, not DRF: mutations require a staff
    account holding the relevant capability, and anonymous callers get 401.
    """

    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='testpass123'
        )
        self.post = BlogPost.objects.create(
            title="Test Post",
            excerpt="Test excerpt",
            content="Test content",
            category="Tech",
            status="published",
        )
        self.draft = BlogPost.objects.create(
            title="Draft Post",
            excerpt="Draft excerpt",
            content="Draft content",
            category="Tech",
            status="draft",
        )
        self.project = Project.objects.create(
            title="Test Project",
            short_description="Short description",
            description="Test description",
        )

    def test_get_blog_posts_list(self):
        """GET /api/posts/ is public, paginated, and hides drafts"""
        response = self.client.get('/api/posts/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        results = data['results']
        self.assertIsInstance(results, list)
        self.assertGreaterEqual(len(results), 1)
        self.assertIn("Test Post", [p['title'] for p in results])
        self.assertNotIn("Draft Post", [p['title'] for p in results])

    def test_get_blog_post_detail(self):
        """GET /api/posts/<id>/ returns a published post"""
        response = self.client.get(f'/api/posts/{self.post.id}/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertEqual(data['title'], "Test Post")
        self.assertEqual(data['id'], self.post.id)

    def test_draft_post_detail_is_hidden(self):
        """A draft post detail is a 404 for the public"""
        response = self.client.get(f'/api/posts/{self.draft.id}/')
        self.assertEqual(response.status_code, 404)

    def test_create_blog_post_unauthorized(self):
        """POST /api/posts/ without authentication is 401"""
        response = self.client.post('/api/posts/', {
            'title': 'New Post',
            'content': 'Content',
            'excerpt': 'Excerpt',
            'category': 'Tech',
        })
        self.assertEqual(response.status_code, 401)
        self.assertFalse(BlogPost.objects.filter(title='New Post').exists())

    def test_create_blog_post_requires_manage_blog(self):
        """A signed-in account without manage_blog cannot create posts"""
        self.client.force_login(self.user)
        response = self.client.post('/api/posts/', {
            'title': 'New Post', 'content': 'Content',
            'excerpt': 'Excerpt', 'category': 'Tech',
        })
        self.assertEqual(response.status_code, 403)

    def test_create_blog_post_authorized(self):
        """POST /api/posts/ with manage_blog creates a draft"""
        self.client.force_login(staff_with('manage_blog'))
        response = self.client.post('/api/posts/', {
            'title': 'New Post',
            'content': 'Content',
            'excerpt': 'Excerpt',
            'category': 'Tech',
        })
        self.assertEqual(response.status_code, 201)
        data = json.loads(response.content)
        self.assertIn('id', data)
        post = BlogPost.objects.get(title='New Post')
        self.assertEqual(post.status, 'draft')

    def test_update_blog_post_unauthorized(self):
        """POST /api/posts/<id>/ without authentication is 401"""
        response = self.client.post(f'/api/posts/{self.post.id}/', {'title': 'Updated Title'})
        self.assertEqual(response.status_code, 401)

    def test_update_blog_post_authorized(self):
        """POST /api/posts/<id>/ with manage_blog updates the post"""
        self.client.force_login(staff_with('manage_blog'))
        response = self.client.post(f'/api/posts/{self.post.id}/', {
            'title': 'Updated Title', 'content': 'Test content',
            'excerpt': 'Test excerpt', 'category': 'Tech',
        })
        self.assertEqual(response.status_code, 200)
        self.post.refresh_from_db()
        self.assertEqual(self.post.title, 'Updated Title')

    def test_delete_blog_post_unauthorized(self):
        """DELETE /api/posts/<id>/ without authentication is 401"""
        response = self.client.delete(f'/api/posts/{self.post.id}/')
        self.assertEqual(response.status_code, 401)

    def test_delete_blog_post_authorized(self):
        """DELETE /api/posts/<id>/ with manage_blog deletes the post"""
        self.client.force_login(staff_with('manage_blog'))
        post_id = self.post.id
        response = self.client.delete(f'/api/posts/{post_id}/')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(BlogPost.objects.filter(id=post_id).exists())

    def test_get_projects_list(self):
        """GET /api/projects/ is public and omits GitHub-derived data"""
        response = self.client.get('/api/projects/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        results = data['results']
        self.assertIsInstance(results, list)
        match = next(p for p in results if p['title'] == 'Test Project')
        for hidden in ('readme_content', 'readme_html', 'commits', 'commit_count'):
            self.assertNotIn(hidden, match)

    def test_get_project_detail(self):
        """GET /api/projects/<id>/ returns the project"""
        response = self.client.get(f'/api/projects/{self.project.id}/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertEqual(data['title'], "Test Project")

    def test_create_project_unauthorized(self):
        """POST /api/projects/ without authentication is 401"""
        response = self.client.post('/api/projects/', {
            'title': 'New Project',
            'description': 'Description',
        })
        self.assertEqual(response.status_code, 401)
        self.assertFalse(Project.objects.filter(title='New Project').exists())

    def test_create_project_authorized(self):
        """POST /api/projects/ with manage_projects creates the project"""
        self.client.force_login(staff_with('manage_projects'))
        response = self.client.post('/api/projects/', {
            'title': 'New Project',
            'short_description': 'Short',
            'description': 'Description',
        })
        self.assertEqual(response.status_code, 201)
        self.assertTrue(Project.objects.filter(title='New Project').exists())

    def test_delete_project_authorized(self):
        """DELETE /api/projects/<id>/ with manage_projects deletes it"""
        self.client.force_login(staff_with('manage_projects'))
        project_id = self.project.id
        response = self.client.delete(f'/api/projects/{project_id}/')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(Project.objects.filter(id=project_id).exists())


class DashboardStatsAPITest(TestCase):
    """Test suite for dashboard stats API view"""
    
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username='regularuser',
            email='regular@example.com',
            password='userpass123'
        )
        self.admin_user = User.objects.create_user(
            username='adminuser',
            email='admin@example.com',
            password='adminpass123',
            is_staff=True,
            is_superuser=True
        )

    def test_anonymous_access_denied(self):
        """Verify anonymous users cannot access the stats API"""
        response = self.client.get('/api/admin/stats/')
        self.assertEqual(response.status_code, 403)

    def test_regular_user_access_denied(self):
        """Verify non-staff users cannot access the stats API"""
        self.client.login(username='regularuser', password='userpass123')
        response = self.client.get('/api/admin/stats/')
        self.assertEqual(response.status_code, 403)

    def test_admin_user_access_allowed(self):
        """Verify staff/admin users can fetch stats"""
        self.client.login(username='adminuser', password='adminpass123')
        response = self.client.get('/api/admin/stats/')
        self.assertEqual(response.status_code, 200)
        
        data = json.loads(response.content)
        self.assertIn('metrics', data)
        self.assertIn('charts', data)
        
        # Verify basic expected keys inside metrics and charts
        metrics = data['metrics']
        self.assertIn('total_blogs', metrics)
        self.assertIn('total_projects', metrics)
        self.assertIn('total_events', metrics)
        self.assertIn('total_templates', metrics)
        self.assertIn('total_campaigns', metrics)
        self.assertIn('total_inquiries', metrics)
        self.assertIn('total_appointments', metrics)
        self.assertIn('total_blog_views', metrics)
        
        charts = data['charts']
        self.assertIn('top_blogs', charts)
        self.assertIn('appointments', charts)
        self.assertIn('inquiries', charts)
        self.assertIn('campaigns', charts)

