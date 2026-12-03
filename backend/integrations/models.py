"""Keep one encrypted draft and one active revision for each outbound service."""

from django.db import models


class ServiceConfiguration(models.Model):
    class Kind(models.TextChoices):
        MAIL = "mail", "邮件服务"
        MODEL = "model", "模型服务"

    kind = models.CharField(max_length=8, choices=Kind.choices, primary_key=True)
    draft = models.TextField(blank=True)
    active = models.TextField(blank=True)
    draft_version = models.PositiveIntegerField(default=0)
    tested_version = models.PositiveIntegerField(default=0)
    active_version = models.PositiveIntegerField(default=0)
    last_test_started = models.DateTimeField(null=True)
