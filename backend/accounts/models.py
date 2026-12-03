"""Persist the email-based user and Django's standard account permissions."""

from uuid import uuid4

from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models.functions import Lower

from .managers import UserManager


class User(AbstractUser):
    """Treat the normalized email as the single login identifier."""

    # 继承 Django 的密码、账号状态和权限字段，只把登录标识换成邮箱。
    username = None
    email = models.EmailField("邮箱", unique=True)
    # 公开主页用独立标识，修改昵称或登录邮箱时链接保持有效。
    public_id = models.UUIDField(default=uuid4, unique=True, editable=False)

    # USERNAME_FIELD 是 Django 认证使用的字段，REQUIRED_FIELDS 是创建管理员时额外询问的字段。
    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []
    # objects 是这个模型的 Manager。项目统一从 User.objects 创建和查询账号。
    objects = UserManager()

    class Meta:
        # A lowercase constraint plus the field's unique index covers direct ORM writes.
        # unique=True 检查是否重复。这里仅拒绝非小写值，不会自动转换。
        constraints = [
            models.CheckConstraint(
                condition=models.Q(email=Lower("email")),
                name="accounts_user_email_lowercase",
            ),
        ]
