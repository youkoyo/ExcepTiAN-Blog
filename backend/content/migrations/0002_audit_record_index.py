"""Index the audit timeline without taking a blocking PostgreSQL write lock."""

from django.contrib.postgres.operations import AddIndexConcurrently
from django.db import migrations, models


class Migration(migrations.Migration):
    # PostgreSQL 要求并发创建索引在事务之外执行，已有审计数据无需转换。
    atomic = False
    dependencies = [("content", "0001_initial")]

    operations = [
        migrations.AlterModelOptions(
            name="auditrecord",
            options={"verbose_name": "审计记录", "verbose_name_plural": "审计记录"},
        ),
        AddIndexConcurrently(
            model_name="auditrecord",
            index=models.Index(fields=["-created_at", "-id"], name="audit_recent_idx"),
        ),
    ]
