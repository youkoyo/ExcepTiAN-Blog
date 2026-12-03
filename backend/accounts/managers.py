"""Create password-hashed accounts whose login identifier is their email."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from django.contrib.auth.base_user import BaseUserManager

# 只给类型检查器导入 User。运行时延迟解析类型注解，避免 models 和 managers 循环导入。
if TYPE_CHECKING:
    from .models import User


class UserManager(BaseUserManager):
    """Keep account construction compatible with Django's management commands."""

    # 让迁移中的历史 User 模型也能使用本项目的创建方法。
    use_in_migrations = True

    @classmethod
    def normalize_email(cls, email: str | None) -> str:
        """Use the same case-insensitive identifier as allauth's email forms."""
        # classmethod 的第一个参数是类。先复用 Django 的标准处理，再做本站的去空白和统一大小写。
        return super().normalize_email(email).strip().lower()

    def get_by_natural_key(self, username: str) -> User:
        # Django 保留了 username 这个参数名，实际查找依据是模型指定的邮箱字段。
        return super().get_by_natural_key(self.normalize_email(username))

    async def aget_by_natural_key(self, username: str) -> User:
        # 异步认证用相同的规范化规则，await 等待父类完成读取。
        return await super().aget_by_natural_key(self.normalize_email(username))

    def create_user(
        self, email: str, password: str | None = None, **extra_fields: Any
    ) -> User:
        """Save an ordinary account, or an unusable password when omitted."""
        email = self.normalize_email(email)
        if not email:
            raise ValueError("An email address is required.")
        # self.model 是与此 Manager 绑定的模型。**extra_fields 允许调用方带上角色等可选字段。
        user = self.model(email=email, **extra_fields)
        # set_password 生成摘要或不可用密码标记。随后用 save 把实例写入数据库。
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(
        self, email: str, password: str | None = None, **extra_fields: Any
    ) -> User:
        """Create the staff account expected by Django's createsuperuser command."""
        # setdefault 只填缺失项。若调用方显式传入 False，下面会报错而不是悄悄修正。
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        if (
            extra_fields["is_staff"] is not True
            or extra_fields["is_superuser"] is not True
        ):
            raise ValueError("A superuser must be staff and have superuser privileges.")
        return self.create_user(email, password, **extra_fields)
