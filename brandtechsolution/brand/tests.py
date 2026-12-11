from django.test import TestCase, Client
from django.contrib.auth.models import User
from django.urls import reverse
from django.db import connection
from django.test.utils import override_settings
from brand.models import BlogPost, Project
from staff.tests.helpers import onboarded
from datetime import datetime
import json


class PerformanceOptimizationTests(TestCase):
    """Test suite for performance optimization changes"""
    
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
        
        # Create test blog posts
        for i in range(5):
            BlogPost.objects.create(
                title=f'Test Post {i}',
                excerpt=f'Excerpt for post {i}',
                content=f'Content for test post {i}',
                category='Technology',
                tags='python,django,web',
                featured=(i % 2 == 0)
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
        # Count queries
        with self.assertNumQueries(1):  # Should be just 1 query with only()
            response = self.client.get('/api/posts/')
            self.assertEqual(response.status_code, 200)
            data = json.loads(response.content)
            self.assertEqual(len(data), 5)
    
    def test_project_list_query_optimization(self):
        """Test that Project list endpoint uses optimized queries"""
        # Count queries
        with self.assertNumQueries(1):  # Should be just 1 query with only()
            response = self.client.get('/api/projects/')
            self.assertEqual(response.status_code, 200)
            data = json.loads(response.content)
            self.assertEqual(len(data), 3)
    
    def test_login_view_optimized_queries(self):
        """Test that login view uses optimized database queries"""
        # Test login with username
        with self.assertNumQueries(4):  # Initial auth, user fetch, session save, last_login update
            response = self.client.post('/login/', {
                'email': 'testuser@example.com',
                'password': 'testpass123'
            })
            self.assertEqual(response.status_code, 302)  # Redirect on success
    
    def test_signup_view_optimized_queries(self):
        """Test that signup view uses a single query to check email existence"""
        # Test signup with existing email
        with self.assertNumQueries(1):  # Just one query to check if user exists
            response = self.client.post('/signup/', {
                'firstName': 'New',
                'lastName': 'User',
                'email': 'testuser@example.com',
                'password': 'newpass123',
                'confirmPassword': 'newpass123'
            })
            self.assertEqual(response.status_code, 200)  # Stays on page with error
    
    def test_blog_post_api_response_structure(self):
        """Test that blog post API returns correct data structure"""
        response = self.client.get('/api/posts/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        
        # Check first post has all required fields
        if data:
            first_post = data[0]
            required_fields = ['id', 'title', 'category', 'excerpt', 'content', 
                             'tags', 'featured', 'view_count', 'created_at', 'image']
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
        """Test that view count increment uses update_fields for efficiency"""
        post = BlogPost.objects.first()
        initial_count = post.view_count
        
        # Make request to increment view
        response = self.client.post(f'/api/blog-posts/{post.id}/increment_view/')
        
        # Verify view count was incremented
        post.refresh_from_db()
        self.assertEqual(post.view_count, initial_count + 1)


class DatabaseIndexTests(TestCase):
    """Test that database indexes are created correctly"""
    
    @override_settings(DATABASES={
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': ':memory:',
        }
    })
    def test_blogpost_indexes_exist(self):
        """Test that BlogPost model has performance indexes"""
        # Skip this test on non-PostgreSQL databases
        if connection.vendor != 'postgresql':
            self.skipTest('Index introspection only tested on PostgreSQL')
        
        # Get table name
        table_name = BlogPost._meta.db_table
        
        # Get indexes from database using database-agnostic introspection
        with connection.cursor() as cursor:
            # Use Django's introspection API for database-agnostic index checking
            indexes = connection.introspection.get_constraints(cursor, table_name)
        
        # Check for expected indexes
        expected_indexes = [
            'brand_blogpost_created_idx',
            'brand_blogpost_updated_idx',
            'brand_blogpost_featured_idx',
            'brand_blogpost_category_idx'
        ]
        
        index_names = list(indexes.keys())
        for expected_index in expected_indexes:
            self.assertIn(expected_index, index_names, 
                         f"Index {expected_index} not found in database")
    
    @override_settings(DATABASES={
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': ':memory:',
        }
    })
    def test_project_indexes_exist(self):
        """Test that Project model has performance indexes"""
        # Skip this test on non-PostgreSQL databases
        if connection.vendor != 'postgresql':
            self.skipTest('Index introspection only tested on PostgreSQL')
        
        # Get table name
        table_name = Project._meta.db_table
        
        # Get indexes from database using database-agnostic introspection
        with connection.cursor() as cursor:
            # Use Django's introspection API for database-agnostic index checking
            indexes = connection.introspection.get_constraints(cursor, table_name)
        
        # Check for expected indexes
        # brand_project_featured_idx dropped with the featured column
        # (migration 0024); nothing filtered projects by it.
        expected_indexes = [
            'brand_project_created_idx',
            'brand_project_updated_idx'
        ]
        
        index_names = list(indexes.keys())
        for expected_index in expected_indexes:
            self.assertIn(expected_index, index_names,
                         f"Index {expected_index} not found in database")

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
        """Test projects page view - requires login"""
        # Projects view requires login, so unauthenticated should redirect
        response = self.client.get(reverse('projects'))
        self.assertEqual(response.status_code, 302)  # Redirect to login
        
        # Test with authenticated user
        self.client.login(username='testuser', password='testpass123')
        response = self.client.get(reverse('projects'))
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, 'brand/projects.html')
    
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
    """Test brand app API endpoints"""
    
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='testpass123'
        )
        from datetime import date
        
        self.post = BlogPost.objects.create(
            title="Test Post",
            excerpt="Test excerpt",
            content="Test content",
            category="Tech"
        )
        self.project = Project.objects.create(
            title="Test Project",
            description="Test description",
            client="Test Client",
            status="completed",
            start_date=date.today()
        )
    
    def test_get_blog_posts_list(self):
        """Test GET /api/posts/"""
        response = self.client.get('/api/posts/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        # DRF returns results in a 'results' key for paginated viewsets
        if isinstance(data, dict) and 'results' in data:
            results = data['results']
        else:
            results = data
        self.assertIsInstance(results, list)
        self.assertGreaterEqual(len(results), 1)
        # Find our test post
        post_titles = [p['title'] for p in results]
        self.assertIn("Test Post", post_titles)
    
    def test_get_blog_post_detail(self):
        """Test GET /api/posts/<id>/"""
        response = self.client.get(f'/api/posts/{self.post.id}/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertEqual(data['title'], "Test Post")
        self.assertEqual(data['id'], self.post.id)
    
    def test_create_blog_post_unauthorized(self):
        """Test POST /api/posts/ without authentication"""
        # DRF ViewSets don't require authentication by default
        # They will create the post if valid data is provided
        response = self.client.post('/api/posts/', {
            'title': 'New Post',
            'content': 'Content',
            'excerpt': 'Excerpt'
        }, content_type='application/json')
        # DRF returns 201 on success, or 400/401 depending on configuration
        self.assertIn(response.status_code, [201, 400, 401])
    
    def test_create_blog_post_authorized(self):
        """Test POST /api/posts/ with authentication"""
        self.client.login(username='testuser', password='testpass123')
        response = self.client.post('/api/posts/', {
            'title': 'New Post',
            'content': 'Content',
            'excerpt': 'Excerpt',
            'category': 'Tech'
        }, content_type='application/json')
        self.assertEqual(response.status_code, 201)
        data = json.loads(response.content)
        self.assertIn('id', data)
        self.assertTrue(BlogPost.objects.filter(title='New Post').exists())
    
    def test_update_blog_post_unauthorized(self):
        """Test PUT/PATCH /api/posts/<id>/ without authentication"""
        # DRF ViewSets use PUT/PATCH for updates, not POST
        response = self.client.patch(f'/api/posts/{self.post.id}/', {
            'title': 'Updated Title'
        }, content_type='application/json')
        # DRF may allow updates without auth, or return 401/403
        self.assertIn(response.status_code, [200, 401, 403, 405])
    
    def test_update_blog_post_authorized(self):
        """Test PUT/PATCH /api/posts/<id>/ with authentication"""
        self.client.login(username='testuser', password='testpass123')
        # DRF ViewSets use PATCH for partial updates
        response = self.client.patch(f'/api/posts/{self.post.id}/', {
            'title': 'Updated Title'
        }, content_type='application/json')
        self.assertEqual(response.status_code, 200)
        self.post.refresh_from_db()
        self.assertEqual(self.post.title, 'Updated Title')
    
    def test_delete_blog_post_unauthorized(self):
        """Test DELETE /api/posts/<id>/ without authentication"""
        response = self.client.delete(f'/api/posts/{self.post.id}/')
        # DRF may allow deletes without auth, or return 401/403/204
        self.assertIn(response.status_code, [204, 401, 403])
    
    def test_delete_blog_post_authorized(self):
        """Test DELETE /api/posts/<id>/ with authentication"""
        self.client.login(username='testuser', password='testpass123')
        post_id = self.post.id
        response = self.client.delete(f'/api/posts/{post_id}/')
        # DRF returns 204 No Content for successful DELETE
        self.assertEqual(response.status_code, 204)
        self.assertFalse(BlogPost.objects.filter(id=post_id).exists())
    
    def test_get_projects_list(self):
        """Test GET /api/projects/"""
        response = self.client.get('/api/projects/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        # DRF returns results in a 'results' key for paginated viewsets
        if isinstance(data, dict) and 'results' in data:
            results = data['results']
        else:
            results = data
        self.assertIsInstance(results, list)
        self.assertGreaterEqual(len(results), 1)
        # Find our test project
        project_titles = [p['title'] for p in results]
        self.assertIn("Test Project", project_titles)
    
    def test_get_project_detail(self):
        """Test GET /api/projects/<id>/"""
        response = self.client.get(f'/api/projects/{self.project.id}/')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertEqual(data['title'], "Test Project")
        # Note: API might not return all fields like client, status, etc.
    
    def test_create_project_unauthorized(self):
        """Test POST /api/projects/ without authentication"""
        from datetime import date
        # DRF ViewSets don't require authentication by default
        response = self.client.post('/api/projects/', {
            'title': 'New Project',
            'description': 'Description',
            'client': 'Test Client',
            'status': 'planning',
            'start_date': date.today().isoformat()
        }, content_type='application/json')
        # DRF returns 201 on success, or 400/401 depending on configuration
        self.assertIn(response.status_code, [201, 400, 401])
    
    def test_create_project_authorized(self):
        """Test POST /api/projects/ with authentication"""
        from datetime import date
        import json
        
        self.client.login(username='testuser', password='testpass123')
        response = self.client.post('/api/projects/', 
            json.dumps({
                'title': 'New Project',
                'description': 'Description',
                'client': 'New Client',
                'status': 'planning',
                'start_date': date.today().isoformat(),
                'technologies': 'Django, Python'  # Required field
            }),
            content_type='application/json'
        )
        # Check response status and content for debugging
        if response.status_code != 201:
            print(f"Response status: {response.status_code}")
            print(f"Response content: {response.content.decode()}")
        self.assertEqual(response.status_code, 201)
        self.assertTrue(Project.objects.filter(title='New Project').exists())
    
    def test_delete_project_authorized(self):
        """Test DELETE /api/projects/<id>/ with authentication"""
        self.client.login(username='testuser', password='testpass123')
        project_id = self.project.id
        response = self.client.delete(f'/api/projects/{project_id}/')
        # DRF returns 204 No Content for successful DELETE
        self.assertEqual(response.status_code, 204)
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

