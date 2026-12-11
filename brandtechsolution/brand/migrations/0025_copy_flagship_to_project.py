"""Copy the homepage flagship copy from SiteContent onto the EduShare
Project row, so the homepage and /products/ render one product from one
place. SiteContent keeps only the flagship_project pointer (0024);
migration 0026 drops the duplicated flagship_* columns.

Problem/Solution copy becomes ProjectNote rows -- the model the
/products/ panels already use -- so the notes render on both pages.
Idempotent: keyed on the edushare slug and note headings, safe to
re-run. Reverse copies the values back onto SiteContent and deletes
the notes it created.
"""
from django.db import migrations


SLUG = "edushare"

SCALARS = [
    "flagship_label",
    "flagship_title",
    "flagship_description",
    "flagship_image_url",
    "flagship_badge",
    "flagship_subtitle",
    "flagship_feature_heading",
    "flagship_technology_heading",
    "flagship_cta_label",
    "flagship_technologies",
    "flagship_stats",
]

# (label field, body field, order)
NOTE_FIELDS = [
    ("flagship_problem_label", "flagship_problem_description", 0),
    ("flagship_solution_label", "flagship_solution_description", 1),
]


def copy_to_project(apps, schema_editor):
    SiteContent = apps.get_model("brand", "SiteContent")
    Project = apps.get_model("brand", "Project")
    ProjectNote = apps.get_model("brand", "ProjectNote")

    project = Project.objects.filter(slug=SLUG).first()
    if project is None:
        return

    # A fresh database may have no SiteContent row yet (it is created
    # lazily on the first admin-panel save). Fall back to the model's
    # field defaults so the flagship copy still lands on the project;
    # the view's slug fallback renders it until the row exists.
    content = SiteContent.objects.filter(pk=1).first()
    has_row = content is not None
    if not has_row:
        content = SiteContent()

    for field in SCALARS:
        setattr(project, field, getattr(content, field))
    project.save(update_fields=SCALARS)

    for label_field, body_field, order in NOTE_FIELDS:
        heading = getattr(content, label_field)
        if heading and not project.notes.filter(heading=heading).exists():
            ProjectNote.objects.create(
                project=project,
                heading=heading,
                body=getattr(content, body_field),
                order=order,
            )

    if has_row:
        content.flagship_project = project
        content.save(update_fields=["flagship_project"])


def copy_back(apps, schema_editor):
    SiteContent = apps.get_model("brand", "SiteContent")
    Project = apps.get_model("brand", "Project")

    content = SiteContent.objects.filter(pk=1).first()
    if content is None:
        return
    project = content.flagship_project or Project.objects.filter(slug=SLUG).first()
    if project is None:
        return

    for field in SCALARS:
        setattr(content, field, getattr(project, field))
    # cta_url was derived from the slug after the move; restore the
    # conventional deep link so the pre-0024 homepage renders as before.
    content.flagship_cta_url = f"/products/#{project.slug}"
    content.save(update_fields=SCALARS + ["flagship_cta_url"])

    notes = {note.order: note for note in project.notes.all()}
    for label_field, body_field, order in NOTE_FIELDS:
        note = notes.get(order)
        if note is not None:
            setattr(content, label_field, note.heading)
            setattr(content, body_field, note.body)
            note.delete()
    content.save()


class Migration(migrations.Migration):
    dependencies = [
        ("brand", "0024_showcase_single_source_additions"),
    ]

    operations = [
        migrations.RunPython(copy_to_project, copy_back),
    ]
