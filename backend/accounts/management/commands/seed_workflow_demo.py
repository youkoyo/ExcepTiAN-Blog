"""Prepare idempotent, synthetic reading and moderation data for the local site."""

from allauth.account.models import EmailAddress
from django.contrib.auth.hashers import make_password
from django.contrib.auth.models import Group, Permission
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.management.demo import DEMO_PASSWORD, require_local_demo_database
from accounts.models import User
from content.models import Comment, Content, Tag
from content.services import create_draft, moderate_comment, transition

EDITOR_CODES = ["view_content", "moderate_content", "view_comment", "moderate_comment"]

# 初次初始化时提供可直接阅读的项目案例。已有案例仍由工作台和审核流程维护。
SHOWCASE_SUMMARY = (
    "以 Shiro 为前端基础，用 Django 与 PostgreSQL 实现内容发布、互动和运营，"
    "并接入可引用站内内容、经用户确认后写入工作台的 DeepSeek Agent。"
)
SHOWCASE_MARKDOWN = """+## 项目概览

这是 TiAN 的个人博客，也是一套可由多人参与的内容系统。访客可以阅读文章和项目，登录用户可以创作、收藏文章和参与讨论。管理员通过后台管理审核、权限和 AI 用量。

前端保留 Shiro 的阅读和导航设计，采用 Next.js 与 React。站内业务接入 Python Django、DRF 和 PostgreSQL。我的工作聚焦在内容工作流、账户权限、评论回复、站内检索和 Agent 的业务接入。

## 一次 Agent 操作怎么走

1. 用户询问站内技术问题。Agent 调用公开检索工具，回复里给出可以打开核对的原文。
2. 用户请 Agent 把整理结果做成文章。服务端保存操作提议，页面显示草稿预览和确认入口。
3. 用户确认后，Django 复核账号归属、版本和有效期，通过创作工作台共用的服务创建草稿。
4. 工作台打开真实保存的稿件。用户可以继续编辑或提交，随后按站点审核设置进入发布流程。

更多实现细节见[DeepSeek 工具调用的确认流程](/blog/deepseek-workflow-guide)。

## 三个技术取舍

- **公开正文与工作稿分开。** 公开页读取已发布修订，作者继续编辑时，当前公开版本仍可阅读。发布状态、索引和审计通过后端业务服务维护。
- **模型提出操作，Django 落实授权。** 聊天通过 SSE 返回过程和答案，写入使用独立确认接口。重复确认读取同一执行结果，跨账号操作受服务端权限约束。
- **单机部署预算可控。** PostgreSQL 承载站内检索和配额，DeepSeek 提供模型推理。本地验证覆盖并发确认、断流、额度以及不同账号之间的访问隔离。

## 验证范围

项目页的录屏用隔离数据库和演示模型复现用户操作，便于独立查看。开发环境已验证过真实 DeepSeek 的流式回复。公网环境还需要验收真实邮件、2 核 2 GB 混合负载及备份恢复。
"""

# 每个元组依次是 URL 标识、类型、标题、摘要、标签、精选标记和 Markdown 正文。
SAMPLES = [
    (
        "django-session-guide",
        "article",
        "Django 会话与 CSRF 实践",
        "用浏览器验证 Cookie 轮换、表单请求和会话注销。",
        "django",
        True,
        "## 请求链路\n\n浏览器读取会话接口后取得 CSRF Cookie。写入时将该值设为请求头。\n\n## 验证方法\n\n```python\nresponse = client.get('/healthz')\nassert response.status_code == 200\n```\n\n[查看 Django 文档](https://docs.djangoproject.com/)",
    ),
    (
        "postgresql-search-guide",
        "article",
        "PostgreSQL 中文搜索笔记",
        "将中文分词后的标题和正文写入 PostgreSQL 搜索向量。",
        "postgresql",
        False,
        "## 设计\n\n分词后构建搜索向量，并用 GIN 索引匹配关键词。\n\n## 验证\n\n用中文词组和英文技术词一起查询，核对排序、过滤和无结果状态。",
    ),
    (
        "deepseek-workflow-guide",
        "article",
        "DeepSeek 工具调用的确认流程",
        "把模型提出的操作和真实业务写入放在两个请求中。",
        "deepseek",
        True,
        "## 提出动作\n\n模型仅生成动作建议。服务端保存目标、版本和有效期。\n\n## 确认动作\n\n用户确认后，业务服务检查所有者，并通过数据库事务实现稳定的重复提交结果。",
    ),
    (
        "personal-blog-case",
        "project",
        "动态博客与用户小管家",
        SHOWCASE_SUMMARY,
        "deepseek",
        True,
        SHOWCASE_MARKDOWN,
    ),
    (
        "release-version-note",
        "article",
        "保留已发布版本的内容修订",
        "审阅新稿期间，访客仍能访问当前有效的公开稿。",
        "django",
        False,
        "## 区分版本\n\n保存时新增工作修订。通过审核后，新修订替代公开版本。\n\n## 处理冲突\n\n提交更新必须携带当前看到的版本号。遇到冲突时重新加载最新内容。",
    ),
    (
        "django-asgi-checklist",
        "article",
        "Django ASGI 断流检查",
        "验证流式响应断开后释放数据库和并发资源。",
        "django",
        False,
        "## 测试取消\n\n开始一个流式请求，在首段返回后主动停止。\n\n## 检查资源\n\n重新发送请求，确认先前的连接不再占用名额。\n\n## 检查上游\n\n模拟网络中断，记录是否向客户端发出终止事件。",
    ),
    (
        "postgresql-version-check",
        "article",
        "PostgreSQL 版本冲突检查",
        "用两个会话复现同一稿件的编辑冲突。",
        "postgresql",
        False,
        "## 双会话\n\n读取同一稿件的版本号，在一个会话保存后用另一会话的旧版本号再次提交。\n\n## 结果\n\n服务返回冲突提示，重新读取后再继续编辑。",
    ),
]

CONTRIBUTOR_SLUGS = {"django-asgi-checklist", "postgresql-version-check"}


def make_account(name: str, **roles) -> User:
    # defaults 只在新建时使用。已存在账号保持密码与角色，后面也会检查角色是否符合预期。
    email = f"{name}@blog.example.test"
    account, created = User.objects.get_or_create(
        email=email, defaults={"password": make_password(DEMO_PASSWORD), **roles}
    )
    if any(getattr(account, key) != value for key, value in roles.items()):
        raise CommandError(
            f"The existing demo identity {email} has unexpected privileges."
        )
    if created:
        EmailAddress.objects.create(
            user=account, email=account.email, primary=True, verified=True
        )
    return account


class Command(BaseCommand):
    help = "Seed local sample content, a reader, an editor and an administrator."

    @transaction.atomic
    def handle(self, **options: object) -> None:
        # 执行 manage.py seed_workflow_demo 时，Django 找到本文件，并调用 Command.handle。
        require_local_demo_database()
        writer = make_account("demo", is_staff=False, is_superuser=False)
        contributor = make_account("sample-author", is_staff=False, is_superuser=False)
        make_account("reader", is_staff=False, is_superuser=False)
        editor = make_account("editor", is_staff=True, is_superuser=False)
        make_account("admin", is_staff=True, is_superuser=True)
        group, _ = Group.objects.get_or_create(name="内容编辑")
        # 权限使用 app_label 和 codename 查找。给编辑组授的是审核与查看，管理员权限另算。
        group.permissions.add(
            *Permission.objects.filter(
                content_type__app_label="content", codename__in=EDITOR_CODES
            )
        )
        editor.groups.add(group)

        tags = {}
        for slug, name in [
            ("django", "Django"),
            ("postgresql", "PostgreSQL"),
            ("deepseek", "DeepSeek"),
        ]:
            tags[slug], _ = Tag.objects.get_or_create(
                slug=slug, defaults={"name": name}
            )

        for slug, kind, title, summary, label, featured, markdown in SAMPLES:
            # 按稳定的 URL 标识跳过已有样例，重复运行时保留用户已经编辑过的演示内容。
            if Content.objects.filter(slug=slug).exists():
                continue
            owner = contributor if slug in CONTRIBUTOR_SLUGS else writer
            item = create_draft(
                owner,
                {
                    "kind": kind,
                    "title": title,
                    "summary": summary,
                    "markdown": markdown,
                    "tags": [tags[label]],
                },
            )
            item.slug = slug
            item.featured = featured
            item.save(update_fields=["slug", "featured"])
            # 走正常投稿、审核链路，演示稿也会有公开修订、检索索引和审计记录。
            item = transition(owner, item.pk, item.version, "submit")
            transition(editor, item.pk, item.version, "approve")

        if not Content.objects.filter(slug="demo-pending").exists():
            pending = create_draft(
                writer,
                {
                    "kind": "article",
                    "title": "本地审核演示稿",
                    "markdown": "## 审核\n\n编辑可通过或填写说明退回本稿。",
                },
            )
            pending.slug = "demo-pending"
            pending.save(update_fields=["slug"])
            transition(writer, pending.pk, pending.version, "submit")

        published = Content.objects.filter(slug="django-session-guide").first()
        if published and not published.comments.exists():
            comment = Comment.objects.create(
                content=published, owner=writer, body="已按步骤验证登录、刷新和退出。"
            )
            moderate_comment(
                editor,
                comment.pk,
                Comment.State.APPROVED,
                expected_updated_at=comment.updated_at.isoformat(),
            )
        self.stdout.write(
            self.style.SUCCESS("Local blog, reading and moderation samples are ready.")
        )
