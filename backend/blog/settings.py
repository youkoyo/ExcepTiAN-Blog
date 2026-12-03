"""Development-ready settings with explicit credentials outside debug mode."""

import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from django.templatetags.static import static
from django.urls import reverse_lazy
from django.utils.text import format_lazy

# 环境变量读出来是字符串。只有显式填 "1" 才启用调试，开发用密钥也只在此时兜底。
DEBUG = os.environ.get("DJANGO_DEBUG") == "1"
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
if DEBUG and not SECRET_KEY:
    SECRET_KEY = "django-insecure-personal-blog-local-development-only"

# 逗号分隔的配置转成 Django 需要的列表，并顺手去掉空白项。
ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
    if host.strip()
]
# 同一公开地址供浏览器 CSRF 检查和邮件链接使用。Next 反代的 Host 是内部地址。
BLOG_FRONTEND_ORIGIN = (
    os.environ.get("BLOG_FRONTEND_ORIGIN", "http://localhost:2323" if DEBUG else "")
    .strip()
    .rstrip("/")
)
CSRF_TRUSTED_ORIGINS = [BLOG_FRONTEND_ORIGIN] if BLOG_FRONTEND_ORIGIN else []
ROOT_URLCONF = "blog.urls"
ASGI_APPLICATION = "blog.asgi.application"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
LANGUAGE_CODE = "zh-hans"
TIME_ZONE = "Asia/Shanghai"
# 首个项目迁移的日期作为初始值，部署可改为正式上线日期。
BLOG_LAUNCH_DATE = os.environ.get("BLOG_LAUNCH_DATE", "2026-11-29")
# 仅允许开发机在本地预览时用 IP Whois 估算本机的出口城市。
BLOG_WEATHER_LOCAL_EGRESS = os.environ.get("BLOG_WEATHER_LOCAL_EGRESS") == "1"
# 只接受可信代理覆盖的 X-Real-IP，请勿设置给能直接访问 Django 的客户端。
BLOG_TRUSTED_PROXY_IPS = {
    value.strip()
    for value in os.environ.get("BLOG_TRUSTED_PROXY_IPS", "").split(",")
    if value.strip()
}
USE_TZ = True

# Django 启动时根据这些路径加载应用、模型等。Unfold 放在 admin 前面，模板才能优先被找到。
INSTALLED_APPS = [
    "unfold",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.postgres",
    "allauth",
    "allauth.account",
    "allauth.headless",
    "rest_framework",
    "drf_spectacular",
    "accounts",
    "content",
    "engagement.apps.EngagementConfig",
    "assistant",
    "integrations",
]
# 请求按列表顺序经过中间件，响应反向返回。先准备 Session，认证才能从中找到用户。
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "blog.api.request_metadata",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "allauth.account.middleware.AccountMiddleware",
]

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        # 允许 Django 到已注册应用的 templates 目录里查找后台模板。
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    },
]

# 用「应用名.模型名」指定项目的用户表，业务代码和迁移也可以用它来声明关联。
AUTH_USER_MODEL = "accounts.User"
AUTHENTICATION_BACKENDS = [
    "django.contrib.auth.backends.ModelBackend",
    "allauth.account.auth_backends.AuthenticationBackend",
]
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": f"django.contrib.auth.password_validation.{validator}"}
    for validator in (
        "UserAttributeSimilarityValidator",
        "MinimumLengthValidator",
        "CommonPasswordValidator",
        "NumericPasswordValidator",
    )
]

# Serve the React client through allauth's browser session, with one origin and no JWT.
HEADLESS_ONLY = True
HEADLESS_CLIENTS = ("browser",)
HEADLESS_ADAPTER = "accounts.headless.BrowserHeadlessAdapter"
ACCOUNT_ADAPTER = "accounts.mail.RuntimeAccountAdapter"
BLOG_INTEGRATION_KEY = os.environ.get("BLOG_INTEGRATION_KEY", "")
HEADLESS_FRONTEND_URLS = {
    # Keep new email credentials out of browser navigation requests and access logs.
    "account_confirm_email": f"{BLOG_FRONTEND_ORIGIN}/auth/verify-email#key={{key}}",
    "account_reset_password_from_key": (
        f"{BLOG_FRONTEND_ORIGIN}/auth/password/reset#key={{key}}"
    ),
    "account_reset_password": f"{BLOG_FRONTEND_ORIGIN}/auth/password/forgot",
    "account_signup": f"{BLOG_FRONTEND_ORIGIN}/auth/register",
}
ACCOUNT_USER_MODEL_USERNAME_FIELD = None
ACCOUNT_LOGIN_METHODS = {"email"}
ACCOUNT_SIGNUP_FIELDS = ["email*", "password1*"]
ACCOUNT_EMAIL_VERIFICATION = "mandatory"
ACCOUNT_LOGIN_ON_EMAIL_CONFIRMATION = False
# 已注册邮箱和新邮箱的公开回执应尽量一致，降低通过表单探测账号是否存在的风险。
ACCOUNT_PREVENT_ENUMERATION = True

# 浏览器用 Session Cookie 保存登录状态，用独立的 CSRF Cookie 为写请求提供凭据。
# HttpOnly 让页面脚本不能直接读取 Session Cookie。
SESSION_COOKIE_SECURE = not DEBUG
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SECURE = not DEBUG
# The same-origin SPA reads this cookie to send X-CSRFToken on write requests.
CSRF_COOKIE_HTTPONLY = False
CSRF_COOKIE_SAMESITE = "Lax"

if DEBUG:
    EMAIL_FILE_PATH = os.environ.get("BLOG_DEV_MAIL_DIR", "")
    # Local automation can read messages from an ignored directory.
    # 调试模式把邮件写到指定目录或终端，便于在本机点开验证和重置链接。
    EMAIL_BACKEND = (
        "django.core.mail.backends.filebased.EmailBackend"
        if EMAIL_FILE_PATH
        else "django.core.mail.backends.console.EmailBackend"
    )
    ACCOUNT_SIGNUP_ENABLED = True
else:
    # 生产邮件由 ECS 环境文件配置。配置齐全后再接收需要发验证信的注册。
    EMAIL_HOST = os.environ.get("BLOG_SMTP_HOST", "").strip()
    EMAIL_HOST_USER = os.environ.get("BLOG_SMTP_USER", "").strip()
    EMAIL_HOST_PASSWORD = os.environ.get("BLOG_SMTP_PASSWORD", "")
    smtp_security = os.environ.get("BLOG_SMTP_SECURITY", "ssl").strip().lower()
    if smtp_security not in {"ssl", "starttls"}:
        raise ImproperlyConfigured("BLOG_SMTP_SECURITY must be ssl or starttls.")
    EMAIL_USE_SSL = smtp_security == "ssl"
    EMAIL_USE_TLS = smtp_security == "starttls"
    EMAIL_PORT = int(
        os.environ.get("BLOG_SMTP_PORT", "465" if EMAIL_USE_SSL else "587")
    )
    EMAIL_TIMEOUT = 10
    DEFAULT_FROM_EMAIL = os.environ.get("BLOG_SMTP_FROM", "").strip() or EMAIL_HOST_USER
    ACCOUNT_SIGNUP_ENABLED = bool(
        EMAIL_HOST and EMAIL_HOST_USER and EMAIL_HOST_PASSWORD
    )

# Every API is private by default. The health probes explicitly opt into public access.
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "blog.api.api_error",
}
SPECTACULAR_SETTINGS = {
    "TITLE": "个人博客 API",
    "VERSION": "1.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "PREPROCESSING_HOOKS": ["blog.schema.business_endpoints"],
    # 不同模型都可能叫 status。给枚举起稳定的名称，避免生成的前端类型意外改名。
    "ENUM_NAME_OVERRIDES": {
        "ContentKind": "content.models.Content.Kind",
        "ContentState": "content.models.Content.State",
        "CommentState": "content.models.Comment.State",
    },
}
STATIC_URL = "/static/"
# STATIC_URL 是浏览器请求的路径前缀，STATIC_ROOT 是 collectstatic 收集文件的目录。
STATIC_ROOT = os.environ.get("DJANGO_STATIC_ROOT", "staticfiles")
UNFOLD = {
    "SITE_TITLE": "个人博客管理",
    "SITE_HEADER": "个人博客",
    "SITE_URL": "/",
    # 后台保持 Unfold 原有控件与状态色，用灰阶覆盖基础文本和主操作颜色。
    "COLORS": {
        "base": {
            "50": "#fafafa",
            "100": "#eeeeee",
            "200": "#e5e5e5",
            "300": "#cccccc",
            "400": "#a3a3a3",
            "500": "#737373",
            "600": "#525252",
            "700": "#404040",
            "800": "#262626",
            "900": "#171717",
            "950": "#111111",
        },
        "primary": {
            "50": "#fafafa",
            "100": "#eeeeee",
            "200": "#dddddd",
            "300": "#cccccc",
            "400": "#aaaaaa",
            "500": "#575757",
            "600": "#333333",
            "700": "#262626",
            "800": "#191919",
            "900": "#111111",
            "950": "#0a0a0a",
        },
    },
    # 后台与 React 前台共用同一套静态光标，不需要在后台加载前台脚本。
    "STYLES": [lambda request: static("site-cursor/cursor.css")],
    "SIDEBAR": {"navigation": "blog.admin_navigation.sidebar_navigation"},
    "DASHBOARD_CALLBACK": "blog.admin_navigation.dashboard_labels",
    # 与 Django 的状态筛选使用同一个查询参数，待审列表仍走原有权限和分页。
    "TABS": [
        {
            "models": [f"content.{model}"],
            "items": [
                {
                    "title": "待审核",
                    "link": format_lazy(
                        "{}?status__exact=pending",
                        reverse_lazy(f"admin:content_{model}_changelist"),
                    ),
                },
                {
                    "title": label,
                    "link": reverse_lazy(f"admin:content_{model}_changelist"),
                    "active": lambda request: not request.GET.get("status__exact"),
                },
            ],
        }
        for model, label in (("content", "全部稿件"), ("comment", "全部评论"))
    ],
}
BLOG_SITE_NAME = os.environ.get("BLOG_SITE_NAME", "开发笔记")
BLOG_OWNER_NAME = os.environ.get("BLOG_OWNER_NAME", "站点作者")
BLOG_CONTACT_EMAIL = os.environ.get("BLOG_CONTACT_EMAIL", "")
BLOG_GITHUB_URL = os.environ.get("BLOG_GITHUB_URL", "")
BLOG_ASSISTANT_MODE = os.environ.get("BLOG_ASSISTANT_MODE", "demo" if DEBUG else "off")
# 单轮先预留额度。流结束拿到完整用量后，再按实际 token 结算。
BLOG_ASSISTANT_RESERVATION = 32000
BLOG_ASSISTANT_USER_BUDGET = int(os.environ.get("BLOG_ASSISTANT_USER_BUDGET", "128000"))
BLOG_ASSISTANT_SITE_BUDGET = int(os.environ.get("BLOG_ASSISTANT_SITE_BUDGET", "512000"))
DEEPSEEK_API_KEY = os.environ.get("DEEPSEEK_API_KEY", "")
DEEPSEEK_MODEL = os.environ.get("DEEPSEEK_MODEL", "deepseek-flash")
DATA_UPLOAD_MAX_MEMORY_SIZE = 196608
# 大图片先落入临时文件。最终图片留在独立目录，通过权限校验后才提供给浏览器。
FILE_UPLOAD_MAX_MEMORY_SIZE = 256 * 1024
MEDIA_ROOT = os.environ.get("BLOG_MEDIA_ROOT") or (
    Path(__file__).resolve().parents[2] / ".local" / "blog-media"
)

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("POSTGRES_DB", "personal_blog"),
        "USER": os.environ.get("POSTGRES_USER", "personal_blog"),
        "PASSWORD": os.environ.get("POSTGRES_PASSWORD", ""),
        "HOST": os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        "PORT": os.environ.get("POSTGRES_PORT", "54329"),
        # Bound connection setup for readiness checks and close connections under ASGI.
        "OPTIONS": {"connect_timeout": 2},
        # ASGI 当前不跨请求复用 Django 数据库连接，小管家流式等待也不会持有长事务。
        "CONN_MAX_AGE": 0,
    },
}
