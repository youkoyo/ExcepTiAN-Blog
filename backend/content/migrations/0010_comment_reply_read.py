"""Track reply acknowledgements with a nullable field on existing comments."""

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("content", "0009_comment_reply"),
    ]

    operations = [
        migrations.AddField(
            model_name="comment",
            name="reply_read_at",
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
    ]
