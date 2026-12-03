"""Assign a distinct public profile identifier to every existing account."""

from uuid import uuid4

from django.db import migrations, models


def fill_public_ids(apps, schema_editor):
    user = apps.get_model("accounts", "User")
    users = user.objects.using(schema_editor.connection.alias)
    # 先加可空列，再按账号生成 UUID，避免迁移时所有既有账号共用同一默认值。
    for pk in users.values_list("pk", flat=True).iterator(chunk_size=1000):
        users.filter(pk=pk).update(public_id=uuid4())


class Migration(migrations.Migration):
    dependencies = [("accounts", "0001_initial")]

    operations = [
        migrations.AddField(
            model_name="user",
            name="public_id",
            field=models.UUIDField(null=True, editable=False),
        ),
        migrations.RunPython(fill_public_ids, reverse_code=migrations.RunPython.noop),
        migrations.AlterField(
            model_name="user",
            name="public_id",
            field=models.UUIDField(default=uuid4, unique=True, editable=False),
        ),
    ]
