# ExcepTiAN Blog

一个可以记录日常、发布文章和项目的个人博客，也是我的 AI 应用开发作品。读者可以浏览、评论和收藏，作者通过创作工作台更新内容，站长可以在 Django 后台管理审核、账号与站点。DeepSeek Agent 接入同一套内容服务，可以搜索原文、整理公开网页，并协助作者写稿和发布。

本地演示可在 [代表项目页](http://localhost:2323/projects/personal-blog-case#agent-demo)查看。演示模式使用隔离数据，无需配置 DeepSeek API Key。首次运行请看[本机启动](#在本机启动)。

## 主要页面

| 页面 | 入口 | 可以体验的功能 |
| --- | --- | --- |
| 首页与关于 | `/`、`/about` | 近期动态、内容时间线、天文照片、随机旧文、在线人数与建站天数 |
| 文章与项目 | `/blog`、`/projects` | 封面、正文图片、作者资料卡、阅读导航。每日 AI 简报有独立的文章分组 |
| 账号与个人资料 | `/auth/login`、`/app/settings`、`/people/<id>` | 邮箱注册和验证、头像、公开资料与社交链接 |
| 阅读与互动 | `/app/library`、`/app/notifications` | 收藏、阅读清单和评论回复通知。通知可定位到具体回复 |
| 创作工作台 | `/studio` | Markdown 编辑、图片上传、草稿、发布及修订。站长可分别切换文章和评论审核 |
| Agent | `/app/assistant` | 流式对话、历史记录、引用、站内搜索、外链摘要、操作确认和用量统计 |
| 管理后台 | `/admin/` | 内容与评论审核、用户和角色、审计、站点文案、AI 用量和定时发布 |
| 服务器状态 | `/admin/server-status/` | 超级管理员查看 CPU、可用内存、磁盘和服务连通性。Linux 环境提供系统指标 |

## 技术栈与架构

| 层 | 实现 |
| --- | --- |
| Web | Shiro、Next.js、React、TypeScript、next-intl。Agent 界面使用按站点主题调整的 Beautiful UI 组件 |
| API 与后台 | Python 3.12、Django、Django REST Framework、django-allauth、Django Unfold。OpenAPI 由 drf-spectacular 生成 |
| 数据 | PostgreSQL 16，使用 Django ORM 和版本化迁移。上传图片存放于可配置的独立目录 |
| Agent | DeepSeek、Pydantic 工具参数校验、SSE 流式事件。定时发帖由独立 Django 管理命令触发 |
| 工程 | pnpm、uv、Ruff、pytest-django、Vitest、GitHub Actions |

```mermaid
flowchart LR
    Reader["浏览器"] --> Web["Shiro / Next.js"]
    Reader --> Api["Django API 和 Unfold 后台"]
    Web --> Api
    Api --> Service["内容、账户与 Agent 服务"]
    Service --> Database[("PostgreSQL")]
    Service --> Files["持久化图片目录"]
    Service --> DeepSeek["DeepSeek API"]
    Scheduler["定时发帖进程"] --> Service
```

Next.js 负责页面渲染，Django 管理会话、权限、内容状态和模型调用。前台和后台共享同源会话，由服务端校验 CSRF、账号权限和内容归属。工作台、后台和 Agent 的写入复用内容服务。公开页面读取当前已发布版本，待审修订可同时保留线上旧版本。

Agent 能查当前时间、天气、本人公开文章数量和具体原文片段，也能整理提供的公开链接。查询公开内容按可见性过滤，读取私稿需要用户为当前轮授权。创建、修改、投稿、下架和删除会先生成待确认动作。确认时服务端重新检查操作者、目标、版本和有效期。对话设置有上下文、工具步骤、超时和用量限制。

## 仓库导览

```text
frontend/apps/web/src/   Shiro 页面、业务组件、语言包与主题
backend/accounts/       用户、邮箱与后台权限
backend/content/        文章、项目、修订、评论、图片与审计
backend/engagement/     公开资料、收藏、推荐、天气与在线统计
backend/assistant/      模型调用、工具、会话、用量与定时发布
backend/blog/           Django 配置、URL、健康探针与服务器状态
backend/tests/          API、权限、Agent 与工作流测试
scripts/                本地启动和源码规模检查
.github/workflows/      GitHub Actions 持续集成
```

开发背景见[项目规划](个人博客与%20DeepSeek%20Agent%20开发规划.md)，功能进度见[逐页任务计划](开发任务计划.md)，协作约定见[代码规范](AGENTS.md)。站主上线前还有[配置待办](待办.md)。

## 求职展示

从[代表项目页](http://localhost:2323/projects/personal-blog-case#agent-demo)可以直接看 Agent 演示、架构取舍和验证范围。录屏用隔离数据和演示模式实走一次流程，包含站内检索、引用、确认生成草稿和工作台回读。启动本地环境并运行 `seed_workflow_demo` 会为新数据库准备案例。发布正式站点时，把该案例通过正式作者的工作台发布，并补项目源码地址及站主联系信息。

后台「内容管理 → 发布设置」可分别切换稿件和评论审核。关闭对应审核后，已验证邮箱的作者提交稿件或发表评论即可公开。重新开启后，新提交进入对应审核队列。已有待审记录可继续在后台处理，管理员已隐藏的评论由作者编辑后也需重新审核。

文章评论显示公开昵称、头像和发表时间，时间按读者设备的时区展示。评论接口返回 `created_at` 和 `author_avatar_url`，未设置头像时返回空字符串。只有评论的账号，其头像随公开内容下已通过的评论对访客可见。

验证邮箱后，可在已公开评论下点击「回复」。回复沿用评论审核设置，显示原评论的昵称与正文片段，点击可定位到原评论所在页。提交评论时可传同一文章下已公开评论的 `reply_to_id`。响应的 `reply_to` 返回原评论的 `id`、公开昵称 `author` 和片段 `excerpt`，原评论删除、待审或隐藏时返回 `null`。列表可用 `focus` 定位仍可见的评论，响应的 `page` 为实际页码。公开评论作者的 `author_id` 可用于访问资料页和悬浮卡，仅发表过公开评论的有效账号也适用。

头像菜单的「回复通知」显示来自他人的已公开回复，历史上符合条件的回复首次显示为未读。接口为 `GET /api/v1/me/comment-replies` 和 `PATCH /api/v1/me/comment-replies/<id>`，由当前会话确定收件人。打开通知可定位到回复，并将其标为已读。

上线前运行 `python manage.py migrate`。迁移新增可空的回复关联和已读时间，历史评论无需回填。回滚应用版本时可以保留数据库列，反向迁移前应确认无需保留对应的回复关系或已读记录。

后台「运营 → Agent 资料与定时发帖」集中设置公开昵称、简介、头像、网站和社交链接，并提供公开作者主页入口。初始化后即可访问主页。有 Agent 管理权限的账号也可从公开主页打开编辑入口。修改聊天欢迎语会更新新建对话页面。人设可直接编辑或通过 UTF-8 的 `.md` 文件导入，保存后用于后续 DeepSeek 对话和定时写作。公开接口 `GET /api/v1/assistant/identity` 只返回作者 UUID、显示名称、头像和欢迎语。

升级前应用 Django 迁移 `assistant.0006_agent_identity`，再重启 Web 和定时发帖进程。迁移添加两个空文本字段，兼容已配置的作者和计划。回滚到 `0005` 会删除这两个字段，如有需要先备份欢迎语和人设。

示例定时任务默认停用。启用即授权该独立作者自动公开，每天最多一篇，运行结果在「定时发帖记录」查看。任务使用现有 DeepSeek 密钥，搜索和写作都可能计费，摘要附有搜索来源链接。没有近期来源或上游出错时记录失败，当天跳过发布。

带「修改定时发帖 Agent」权限的后台人员，也可在 Agent 聊天中描述定时任务，例如「每天北京时间上午 9 点发布一篇 AI 热点 Top 10」。确认卡展示实际生效的时间、关键词和写作要求，确认后更新后台同一项每日计划。修改时间或主题、暂停任务也使用同一确认流程。

首次用空库部署时，进入后台「运营 → Agent 资料与定时发帖」，点击「初始化 Agent 作者」。页面会创建独立作者并打开配置表单，自动发布默认停用。也可以在 `backend` 运行 `uv run --locked --env-file ../.env python manage.py run_editorial --init` 创建同一个作者。

要让计划开始执行，部署时用系统服务守护 `uv run --locked --env-file ../.env python manage.py run_editorial --watch`，或用 cron 每分钟运行一次同一命令去掉 `--watch`。Windows 本地可运行 `./scripts/start-editorial.ps1`。时间按 `Asia/Shanghai` 解释，当天两小时内可以补跑。定时服务独立于 Web 进程，运行记录会在任务实际开始执行后出现。

搜索阶段使用 DeepSeek 的日期过滤，发布前仍检查来源时间必须在过去 24 小时内。当天任务因 `no_recent_sources` 失败时，可在 `backend` 运行 `uv run --locked --env-file ../.env python manage.py run_editorial --retry-no-sources` 人工重试同一条记录。该命令只处理当天的这一类失败，找到合格来源并生成简报后会按原计划公开发帖。

当天任务失败后，把计划改到晚于失败完成时间的同一天时刻，定时服务会在新时刻重新执行同一条记录。成功发布后当天更改时间也不会重复发帖。

其他上游错误修复后，可用 `uv run --locked --env-file ../.env python manage.py run_editorial --retry-failed` 补跑。该命令只领取当前计划时刻已到、尚未发表的当天失败记录，成功后会公开发帖。后台会分别记录搜索结构异常、写作回复被截断、空回复和简报 JSON 不符合结构的错误。

「搜索关键词」支持最多三个独立栏目，例如 `政经:国内政策 国际关系 外交 选举 | 科技:芯片 消费电子 航天 网络安全 | AI:大模型 开源模型 AI 产品 人工智能研究`。每个栏目单独请求最多 50 条搜索结果，按时间和链接筛选后最多保留 12 条候选。正文按栏目显示选中的报道、影响与来源链接。普通单组关键词沿用原有方式，多栏目配置会增加搜索用量。部署此调整只需更新后端代码并重启 Django，回滚旧代码前可先将搜索关键词恢复为单组。

政治与公共事务、科技、AI 栏目没有合格搜索结果时，可分别使用中国新闻网、IT之家与 Ars Technica、TechCrunch 与 Ars Technica 的公开 RSS 补充候选。RSS 使用同样的 24 小时时间窗口。定时服务需要能访问所用的 RSS 地址。

## 站点文案

后台「运营 → 站点文案」按语言编辑首页欢迎语、轮播短句和关于页小标题与正文。短句每行一条，按顺序每 10 秒切换。文案会在刷新页面时生效。应用 `content.0007_site_copy` 和 `0008_seed_site_copy` 创建并预填三种语言的文案。回滚到 `0006` 前，先备份编辑过的内容。

首页时间线下方的「风向标」提供天文图片、旧文随机阅读、远方电台、国内地名题和互动风迹。旧文复用公开内容接口，跳过首页近期列表中的条目及每日 AI 简报。电台通过读者点击打开外站。地名题的选项和出处可在对应前端数据模块维护。

天文面板的同源接口为 `GET /api/windsock/astronomy`，Next.js 服务端从 NASA 读取并缓存公开内容，部署时需允许访问 NASA 数据源。条目保留 NASA 日期、署名与原文链接。有第三方版权标记的条目在 NASA 原站查看，备用图片独立标注出处。

## 导航天气与站点统计

Agent 聊天遇到近期公开新闻或明确的联网搜索请求时，会在独立的只读轮次通过 Chat Completions 启用 DeepSeek 原生 `deepseek_web_search`。这个请求只带当前消息，验证原生引用后通过原有 SSE 来源列表输出。没有可用引用时会说明无法核实。站内查询、用户提供的外链、内容变更和定时简报继续走各自原有的流程。

Agent 的 `get_current_datetime` 使用服务器时钟和读者显示时区。会话请求可带 `time_zone`、`weather_city` 和 `locale`。天气工具复用导航栏选定的城市或已启用的网络定位，只向模型返回公开天气字段。常见中文日期、时间和天气问题可直接用工具回答，发送 `clock` 或 `weather` 进度事件，并按零模型 token 结算。

顶部导航在账号图标左侧显示城市、天气和当地时间。「关于」页与管理后台共用在线人数与建站天数口径。浏览器在可见页面每 45 秒上报一次。最近两分钟内，未登录按浏览器计数，已登录按账号去重。服务器只保留短期在线记录。后台首页在刷新时重新读取统计。

- 上线前通过 `python manage.py migrate` 创建在线记录表。可用 `BLOG_LAUNCH_DATE` 设置正式建站日，格式为 `YYYY-MM-DD`，按站点时区计算已过天数。初始日期取项目首个迁移的日期。
- `GET /api/v1/site/status` 读取汇总，`POST` 通过同源 CSRF 校验后接收随机浏览器 ID。天气接口 `GET /api/v1/site/weather` 只返回估算城市、时区和天气，无法识别公网 IP 时返回 204。
- 反代部署时，边缘代理应覆盖 `X-Real-IP` 为真实客户端地址。Django 应仅允许代理访问。配置 `BLOG_TRUSTED_PROXY_IPS` 为直连 Django 的受信代理地址，并使用 Uvicorn 的 `--no-proxy-headers` 让 Django 保留直连地址用于校验。读者可以从导航天气入口手动设置城市，或恢复按网络估算。手动设置仅保存在当前浏览器。接口的可选 `city` 参数通过 Open-Meteo 查找城市，适用于本机预览和 IP 定位不准确时。
- 城市由 [IP Whois](https://ipwhois.io/documentation) 估算，天气使用 [Open-Meteo](https://open-meteo.com/en/docs) 的非商业接口。导航栏使用城市时区，无法取得时区时使用浏览器时区。
- 第三方暂时查不到结果时只缓存 30 秒。天气服务请求失败可在 Django 日志中按供应商域名和错误类型排查。
- 开发机同意使用 IP Whois 后，可在本地 `.env` 设置 `BLOG_WEATHER_LOCAL_EGRESS=1`。这只在开发模式、直连地址和访问域名都属于本机回环时生效，返回的是开发机公网出口的估算城市。启用 VPN 或代理时可能会显示出口节点所在的城市。

## 在本机启动

需要 Node.js 24、Corepack、Docker Compose、`uv` 和 PowerShell 7.4 或更新版本。`uv` 根据 `backend/.python-version` 准备 Python 3.12。以下命令在项目根目录执行。若当前终端使用工作区内的 `uv`，先加载对应路径。

```powershell
if (Test-Path '.local/tools/bin/uv.exe') {
    $env:Path = "$(Join-Path $PWD '.local/tools/bin');$env:Path"
    $env:UV_CACHE_DIR = Join-Path $PWD '.local/uv-cache'
    $env:UV_PYTHON_INSTALL_DIR = Join-Path $PWD '.local/uv-python'
}
```

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d --wait database
corepack pnpm --dir frontend install --frozen-lockfile --ignore-scripts
```

首次启动或代码包含新迁移时，从项目根目录准备数据库和演示数据。`seed_workflow_demo` 可重复运行，保留已有演示内容。命令仅可在启用调试并使用本机数据库时运行。

```powershell
Push-Location backend
try {
    uv sync --locked
    uv run --locked --env-file ../.env python manage.py migrate
    uv run --locked --env-file ../.env python manage.py seed_workflow_demo
} finally {
    Pop-Location
}
```

从项目根目录使用两个终端启动后端和前端。

```powershell
./scripts/start-backend.ps1
```

```powershell
./scripts/start-frontend-preview.ps1
```

`localhost:2323` 用于验收，运行已经构建的 Next.js 预览。首次启动会构建，以后重启直接复用上一次成功版本。前端代码改动后，用下列命令构建、核对首页和交互脚本，然后切换到新版。构建期间，当前预览继续服务。后端代码或内容改动无需重新构建前端。

```powershell
./scripts/start-frontend-preview.ps1 -Build
```

需要热更新时，可另开开发端口，保留 `2323` 给验收使用。

```powershell
corepack pnpm --dir frontend --filter @shiro/web exec next dev --hostname localhost --port 2325 --webpack
```

开发端口用于前端调试。需要用该端口执行账号和发文等带 CSRF 的操作时，后端的 `BLOG_FRONTEND_ORIGIN` 应匹配测试入口。

打开 [Shiro 首页](http://localhost:2323/)、[文章](http://localhost:2323/blog)、[项目](http://localhost:2323/projects) 或 [关于](http://localhost:2323/about)。文章和项目支持关键词、标签和分页。文章列表默认展示「用户文章」，可切换到「每日 AI 简报」浏览定时发布的历史内容。搜索、标签和分页都在选中的栏目内生效。公开列表 API 可选 `source=community` 或 `source=digest`，省略时返回两类。点击首页或列表中的条目即可打开公开正文，项目详情还会展示已配置的演示和源码地址。Next.js 在服务端读取 Django 公开接口。本地 Django 默认使用 8000 端口，其他地址可按 [前端配置示例](frontend/apps/web/.env.template) 设置。Shiro 前端保留上游 [许可证](frontend/LICENSE) 和 [附加条款](frontend/ADDITIONAL_TERMS.md)。使用以下地址检查 Django 和 PostgreSQL 的运行状态。

| 地址 | 预期结果 |
| --- | --- |
| `http://127.0.0.1:8000/healthz` | HTTP 200，Django 进程可响应 |
| `http://127.0.0.1:8000/readyz` | HTTP 200，已连接 PostgreSQL。断开数据库时返回 503 |

验证降级时可运行 `docker compose stop database`，刷新首页，然后用 `docker compose up -d --wait database` 恢复。此项仅操作当前项目的本机开发容器。关闭预览用 `./scripts/start-frontend-preview.ps1 -Stop`，后端在启动终端按 Ctrl+C 停止。

## 本地演示账号

所有演示账号使用本地密码 `BlogDemo!2026`。

| 账号 | 用途 |
| --- | --- |
| `demo@blog.example.test` | 访问工作台、创建或投稿、用小管家操作本人稿件 |
| `reader@blog.example.test` | 验证跨账号隔离、发评论、测试阅读清单和推荐 |
| `editor@blog.example.test` | 进入审核后台，审核内容与评论 |
| `admin@blog.example.test` | 管理账号、组权限和标签 |

## 验收账户

1. 打开 [本地登录页](http://localhost:2323/auth/login)，使用演示邮箱 `demo@blog.example.test` 和演示密码 `BlogDemo!2026`。
2. 先输入错误密码，应看到错误提示。再输入正确密码，应跳转到博客首页，在右上角「账号菜单」中查看已登录邮箱。
3. 刷新后再次打开「账号菜单」，点击「退出登录」并刷新，应恢复为「登录」链接。
4. 从登录页进入注册或忘记密码。开发邮件默认在 Django 终端输出，也可在启动后端前用 `BLOG_DEV_MAIL_DIR` 指定目录。取邮件中的完整链接，确认邮箱或更新密码，再回到登录页。

Shiro 在同一域名下将 `/_allauth/` 转发到 Django。生产环境将 `BLOG_FRONTEND_ORIGIN` 设置为站点的 HTTPS 地址，Django 使用该地址设置 CSRF 白名单并生成邮件链接。

登录使用 allauth 浏览器 API。`POST /_allauth/browser/v1/auth/login` 建立会话，`GET /_allauth/browser/v1/auth/session` 读取会话并提供 CSRF Cookie，`DELETE` 同一地址清除会话。登录和退出请求都带 `X-CSRFToken`。退出成功后，接口以 `401` 表示会话已变为匿名。 [allauth 浏览器 API](https://docs.allauth.org/en/latest/headless/openapi-specification/)

## 验收邮箱验证

在前后端已启动的情况下，从项目根目录进入 `backend`，生成一封本地演示邮件。每次执行会创建一个新的未验证账号，并将邮件打印在终端。

```powershell
Push-Location backend
try {
    uv run --locked --env-file ../.env python manage.py issue_demo_verification
} finally {
    Pop-Location
}
```

1. 从终端复制 `/auth/verify-email#key=…` 的完整地址，在未登录的浏览器中打开。页面应显示邮件里 `To:` 对应的收件邮箱。
2. 点击「确认邮箱」，应看到「邮箱已验证」。点击「前往登录」，用收件邮箱和本地演示密码 `BlogDemo!2026` 登录。
3. 再打开原链接，页面应提示链接无法使用。直接访问 [无凭据的邮箱验证页](http://localhost:2323/auth/verify-email) 可检查缺少凭据的提示。无效和过期凭据由自动化测试覆盖。

页面复用 allauth 的 `GET` 和 `POST /_allauth/browser/v1/auth/email/verify`。读取会检查凭据和设置 CSRF Cookie，点击确认后才提交写入。新链接使用 URL 片段传递凭据，浏览器导航请求不会发送片段。

## 验收创作工作台列表

1. 登录后从头像菜单选择「创作工作台」，或直接打开[工作台](http://localhost:2323/studio)。访客会看到登录入口，登录后返回工作台。
2. 使用作者演示账号通过类型和状态筛选稿件。刷新页面核对筛选是否保留。已公开的稿件可打开公开版本。
3. 换成读者演示账号，确认作者的稿件未出现在列表中。列表使用同域 `GET /api/v1/studio/contents`，类型、状态和分页交给 Django 处理。

## 验收新建草稿

1. 登录后在工作台选择「新建内容」。选择文章或项目，填写标题和正文。正文默认使用 Shiro 的 Lexical 富文本编辑器，也可以切换到 Markdown 源码。项目可选填演示与源码地址，两类内容均可选填摘要和标签。
2. 点击「预览」查看服务端渲染结果。预览使用同域 `POST /api/v1/studio/preview`，提交 Markdown 并返回经清洗的 HTML。
3. 「保存草稿」保留私有稿件。「提交发布」一次创建稿件并进入审核，审核通过后公开。两种操作都使用 `POST /api/v1/studio/contents`，用可选字段 `submit_for_review` 区分，成功后返回工作台。

### 正文图片与封面

- 在「封面」区上传、更换或移除封面。文章列表把封面放在标题和摘要右侧。没有封面时取当前公开版本的第一张站内正文图，按比例完整缩放。列表接口 `GET /api/v1/contents` 会在这种情况下返回可选预览地址 `inline_image_url`。文章详情仍按 16∶9 显示封面。在富文本工具栏点「插入图片」，图片会出现在所选段落下方。
- 项目列表沿用 Shiro 的图标网格，项目图片显示在标题和介绍下方。封面优先，缺少封面时使用公开正文的第一张站内图片。项目详情展示完整正文中的图片，并按 16∶9 展示设置的封面。
- 支持静态 JPEG、PNG 和 WebP。单图最多 5 MB、1200 万像素，正文最多引用 16 张不同的图片。Django 将上传压缩为最长边不超过 1920 像素的 WebP。账号最多上传 200 张，移除封面或正文引用后，文件仍保留供旧修订使用。
- 同源 `POST /api/v1/studio/images` 接收 `multipart/form-data` 的 `file` 字段。保存稿件时，`cover_image_id` 为空表示移除封面。图片随稿件审核发布，作者及有权限的审核员可查看相应的待审核图片。
- 部署时先执行数据库迁移，给 `BLOG_MEDIA_ROOT` 配置可持久化、可写入的目录，并与数据库一并备份。反向代理应放行这个上传接口的 5 MB 图片和表单开销，其他写请求维持原有限制。图片读取走 Django 的 `/api/v1/media/<id>`，媒体目录应放在静态文件目录之外。

## 验收编辑与投稿

1. 在 [Shiro 创作工作台](http://localhost:2323/studio) 点击自己的稿件标题。编辑页复用新建页的富文本编辑、Markdown 源码和预览，已公开的稿件可以从这里打开公开版本。
2. 点击「保存草稿」可继续编辑。点击「提交发布」会保存当前修改并提交审核。已有公开版本会保留到新版本通过审核，或作者主动下架。
3. 将同一篇稿件打开到两个标签页。在第一个标签页保存后，再到第二个标签页修改并保存。页面提示版本冲突并保留输入。点击「加载最新版本」后，确认是否放弃本页的修改。
4. 下架或删除前先核对弹窗中的稿件标题。下架后稿件仍可在工作台编辑和重新投稿。删除后稿件从工作台和公开页面移除。

## 验收管理员登录

1. 访客打开[管理后台](http://localhost:2323/admin/)会进入 Django Unfold 登录页。用本地管理员或编辑的演示邮箱和密码登录，应跳回原先访问的后台页面。
2. 用管理员或编辑账号登录博客，打开右上角头像菜单，选择「管理后台」。登录和会话查询响应中的 `meta.can_access_admin` 由 Django 的后台权限检查给出，前端用它显示入口。
3. 输入错误密码应留在登录页并看到提示。普通读者的头像菜单中没有后台入口，直接访问后台也会被拦截。编辑可以访问审核功能，用户管理需要管理员权限。
4. 后台与博客共用当前浏览器的 Django 会话。在后台退出后，刷新博客也会回到未登录状态。

本地 Next.js 将 `/admin/` 和后台使用的 `/static/admin/`、`/static/unfold/`、`/static/site-cursor/` 转发到 Django。部署关闭 `DJANGO_DEBUG` 后，运行 `python manage.py collectstatic --noinput`，由站点反向代理从 `DJANGO_STATIC_ROOT` 提供后台静态文件，后台业务请求仍由 Django 处理。

## 验收后台首页

1. 用管理员账号打开[后台首页](http://localhost:2323/admin/)，确认侧栏分为「内容管理」和「账号与权限」，可进入内容审核、评论审核、标签、用户、角色和邮箱记录。
2. 换用演示编辑账号，确认侧栏和首页只提供内容审核与评论审核。直接打开其他后台模块地址时应返回 403。
3. 在手机尺寸下打开左上角导航，进入评论审核。切到其他模块时，侧栏高亮随页面切换。

## 查看服务器状态

用站长的 Django 超级管理员账号打开后台侧栏的「运维 → 服务器状态」，也可访问 `/admin/server-status/`。页面显示 CPU 使用率和负载、系统可用内存、Swap、磁盘余量、系统运行时间与数据库探测结果。首次采集需要两次 CPU 读数才能计算使用率。页面可见时自动每 10 秒采样，最近 10 分钟的曲线只保存在当前页面。手动刷新按钮可立即获取一次读数。

将 Django 直接运行在 Ubuntu ECS 上时，CPU、内存和系统盘就是 ECS 实例的指标。Docker 中运行的 PostgreSQL 仍通过 Django 的现有连接配置探测。如果将 Django 本身放进容器，页面展示容器能访问的 Linux 指标，其中 CPU 和内存可能仍反映主机视图，磁盘按容器内挂载统计。Windows 本地开发只展示 Django 和数据库连通状态。若整个 Django 服务或后台会话依赖的数据库不可访问，请通过 ECS 控制台检查。

上线使用现有 `/admin/` 反代和 `collectstatic` 流程。该页面无需新依赖、数据库迁移或额外常驻进程，回滚应用版本即可移除入口。

## 验收内容发布与阅读

1. 访问 [创作工作台](http://localhost:2323/studio)，用作者账号新建内容并提交发布。另一个普通账号直接访问编辑链接时应被拒绝。
2. 用编辑账号打开 [内容审核](http://localhost:2323/admin/content/content/)，在「待审核」中找到稿件，再选择「审核通过并发布」。访客可以在 [文章列表](http://localhost:2323/blog) 搜到文章并打开详情。
3. 修订已有公开稿时，审核详情提供「当前公开版本」链接。填好原因后点击「退回修改」，作者可以在工作台看到原因。修订通过后才替换公开版本。展开「下架公开版本」并确认后，公开列表和详情会移除内容。
4. 用读者账号在[文章详情的评论区](http://localhost:2323/blog/django-session-guide#comments)发表评论。编辑在[待审评论](http://localhost:2323/admin/content/comment/?status__exact=pending)通过后，访客才能看到。作者编辑评论会重新送审，编辑确认隐藏后访客也不再看到它。
5. 在 Shiro 文章详情可以独立切换收藏和阅读状态，再打开 [阅读清单](http://localhost:2323/app/library) 检查两个页签。
6. 在 Shiro 的 [个人设置](http://localhost:2323/app/settings) 开启个性化，在文章列表搜索 Django，再到 [为你推荐](http://localhost:2323/app) 查看推荐及理由。

## 验收用户管理

1. 用管理员账号打开[用户管理](http://localhost:2323/admin/accounts/user/)，按邮箱搜索，并通过账号状态筛选查看已启用或已停用的用户。
2. 打开测试用户详情，展开「停用账号」，核对邮箱后确认。测试账号的新登录请求和已登录会话的受保护请求都应被拒绝。
3. 在同一详情页确认「重新启用账号」，验证可以再次登录。用编辑或普通账号访问用户管理，核对后台权限。

## 验收角色与权限

1. 用超级管理员打开[角色与权限](http://localhost:2323/admin/auth/group/)，创建测试组。在权限列表中选择内容审核的 `Can view 内容审核` 和 `可审核发布内容`。评论审核也分别提供查看权限和审核权限。
2. 在[用户管理](http://localhost:2323/admin/accounts/user/)打开测试账号，启用「工作人员状态」，在「组」中加入该组。保存后回到角色列表，可核对组的成员数。用测试账号打开后台，从「内容审核」审核一篇测试稿件。
3. 从组里移除审核权限，刷新测试账号原来的审核页，确认详情仍可查看，审核操作已停用。再从测试账号移除该组，确认菜单入口消失，直接访问详情也会被拒绝。编辑和普通账号均无法修改自己的授权。

## 验收标签管理

1. 用管理员打开[标签管理](http://localhost:2323/admin/content/tag/)，填写标签名称和标识。刷新[文章列表](http://localhost:2323/blog)，标签筛选菜单应出现新名称。
2. 在工作台为测试稿件选择该标签，投稿并审核通过。后台修改标签名称，刷新文章后用新名称筛选，应该仍能找到该篇稿件。修改标签标识后，原筛选链接需要使用新标识。
3. 打开已被引用的标签详情，核对引用提示。草稿、公开版本和历史修订使用的标签都受到删除保护。另建一个未引用的标签，打开删除确认页后确认，刷新文章后应从菜单中消失。

## 验收个人资料与设置

1. 从博客右上角的头像菜单打开 [个人设置](http://localhost:2323/app/settings)。未登录时可在该页点击登录，成功后会回到设置页。
2. 修改「显示名称」和「个人简介」并保存，刷新后核对保存结果。使用站点语言菜单切换中文、英文或日文，核对设置页和账号菜单的文案。
3. 切换「启用个性化推荐」，刷新后核对状态。展开「清空推荐兴趣」并确认，检查清空结果及开关的当前状态。退出并登录另一测试账号，核对两份资料和偏好各自独立。

设置页通过同域 `/api/v1/me/profile`、`/api/v1/me/preferences` 和 `/api/v1/me/interests` 与 Django 通信。接口从已验证的当前会话确定账号，浏览器请求使用站点现有的 CSRF 保护。

## 验收收藏与阅读清单

1. 登录后打开一篇文章，例如 [Django 会话与 CSRF 实践](http://localhost:2323/blog/django-session-guide)。在正文上方点「收藏」，并在阅读状态菜单选择「待读」。
2. 从文章工具区或右上角头像进入 [阅读清单](http://localhost:2323/app/library)，在「收藏」中找到文章。取消收藏后切到「阅读状态」，同一篇文章仍会显示为「待读」。可以改为「已读」或从阅读清单移出。
3. 刷新检查状态是否保存。切换另一个账号，核对两人的收藏和阅读状态独立。

清单使用同域 `GET /api/v1/me/library` 按页获取数据。文章详情读写当前条目的状态时使用 `GET/PATCH /api/v1/me/library/{content_id}`，每次更新只提交发生变化的字段。

## 验收个性化首页

1. 登录后从头像菜单打开 [为你推荐](http://localhost:2323/app)。在 [个人设置](http://localhost:2323/app/settings) 开启个性化推荐。
2. 在 [文章列表](http://localhost:2323/blog) 搜索「Django 会话与 CSRF 实践」，返回推荐页查看主题和理由。用另一账号搜索「PostgreSQL 中文搜索笔记」，核对推荐主题不同。首次公开发布时也会从稿件标签累计兴趣。
3. 在设置中关闭个性化推荐或确认清空兴趣，回到推荐页查看「近期发布」。审核下架的内容会从推荐列表中移除。

推荐由 `GET /api/v1/me/recommendations` 返回。文章或项目的第一页关键词结果展示后，浏览器通过 `POST /api/v1/me/interests/search` 提交最多三个公开内容 ID。Django 读取当前账号的开关、重新核对内容的公开性，再按主题累计权重。推荐记录只保存标签权重。

## 验收后台审计

1. 用超级管理员登录，从后台「运营」进入 [审计记录](http://localhost:2323/admin/content/auditrecord/)。授权给其他工作人员时，在角色中分配 `content.view_auditrecord`。
2. 用测试账号完成一次内容审核发布或角色修改。在审计页输入操作者邮箱，用列表上方的日期链接缩小时间范围，再按事件类别筛选。也可以输入完整目标编号定位一次小管家确认。
3. 打开记录详情，核对发生时间、操作者、操作和目标编号。记录页只提供查询权限，正文、对话内容及登录凭据没有写入业务审计。

此前的内容操作、评论审核和小管家确认沿用已有业务审计数据。角色变更从本次接入开始追加业务事件。对于仍存在的用户和角色，可在 Django 后台对象的历史中查看更早的变更。

`content.0002_audit_record_index` 新增日期排序索引并保留原有审计行。当前 `content.0003_article_images` 已加入图片和封面引用，整组迁移的回滚以目标版本和数据库备份为准。

## 验收 AI 用量与开关

1. 用本地管理员登录，在后台「运营」进入 [AI 用量与开关](http://localhost:2323/admin/assistant/chatusage/)。页面显示今日全站计入额度、站点和账号每日预算。用邮箱和日期筛选账号记录，筛选合计覆盖全部匹配页。
2. 在演示环境发送一次小管家请求并刷新后台，确认账号记录出现。演示模式结算为 0 Token。真实调用按上游回传的 Token 结算，暂停或断流时只有无法确认上游用量的记录才保留预留额度。
3. 点击「暂停小管家」，再点「确认暂停」。新对话与尚未执行的待确认动作返回 `503`、`assistant_paused`。已获准的对话可以完成，已成功的确认重试会读回原结果。普通文章查询和发文保持可用。
4. 点击「恢复小管家」后再发起演示请求，在审计记录的「小管家操作」下可找到两次开关事件。授予 `assistant.view_chatusage` 可只读查看用量，再授予 `assistant.change_leasegate` 才可操作开关。

数据库开关在所有后端进程间共享，恢复后按当前环境配置的模型模式提供服务。部署先执行 `assistant.0002_runtime_control` 迁移。回滚到旧代码后，需要禁止新对话时将 `BLOG_ASSISTANT_MODE` 设为 `off`。回迁 `assistant` 到 `0001_initial` 会移除开关状态，用量和审计记录仍保留。

## 验收用户小管家

从 Shiro 顶部导航打开 [Agent](http://localhost:2323/app/assistant)。用已验证的账号登录。点击能力入口会填入示例，发送前可以修改。历史侧栏按最近活动列出本人会话，手机端可以点「历史对话」打开。新对话在首条可处理的消息发出后保存，刷新后可从侧栏重新打开或删除。页面支持中英日语言切换。

本地验证可以使用 `BLOG_ASSISTANT_MODE=demo`。接入真实模型时，在服务端 `.env` 设置 `BLOG_ASSISTANT_MODE=deepseek` 和 `DEEPSEEK_API_KEY`，然后重启后端。示例文件的密钥项留空，浏览器始终访问同域 Django 接口。

- 发送「搜索 Django」后打开引用，发送「推荐几篇站内文章」检查推荐理由。
- 发送「我已经发布了几篇文章？」检查本人当前公开文章总数。这种独立计数问题由站内查询处理，模型用量为零。项目、未公开稿件和已下架文章不计入，旧版本仍公开的待审修订计一次。
- 在 DeepSeek 模式发送「我之前发布的《文章标题》里，P95 延迟是多少？」检查数值和原文链接。Agent 按本人公开文章定位，再读取当前公开版本中匹配的原文片段。查询公开版本无需授权读取私稿。
- 发送「帮我写一篇 Django 学习笔记」，检查草稿预览并确认。保存结果带有工作台链接。
- 从工作台链接获取内容 ID，继续发送「修改 #ID：这里是更新后的正文」「投稿 #ID」或「删除 #ID」。每项操作都需要确认。
- 在回复期间点击「停止」，可结束本轮流式请求。站内引用在新标签页打开，便于保留对话。待确认操作在当前对话内展示预览和结果。
- 「处理过程」显示本轮实际经历的查询、读取和生成步骤。发送前可开启「深度思考」，DeepSeek 会在本轮先推送思考内容，再推送答案。开关发送后复位，思考文本只在当前页面展示并计入本轮用量。独立文章计数直接显示数据库结果。 [DeepSeek 思考模式](https://api-docs.deepseek.com/zh-cn/guides/thinking_mode/)
- 需要把本人稿件作为素材时，勾选「本轮可读取我的稿件」。发出消息后下一轮恢复默认，未再次授权时不会重发包含授权轮次的上下文。
- 发送「把这篇新闻整理为要点」并附一条公开网页链接，检查回复及原文来源。附链接要求整理知识笔记并保存时，确认草稿预览后在工作台查看。遇到登录、付费或无法读取的页面，可以复制正文后继续。演示模式会提示外链读取需要启用 DeepSeek。

会话列表使用 `GET /api/v1/assistant/conversations`，带签名游标分页。详情和删除使用同一路径下的会话 ID。对话接口带 `conversation_id` 时，从数据库恢复最近两轮已完成且符合本轮授权的上下文。历史保存用户消息、回复和来源，操作提议仍按原确认流程处理。每个会话最多 100 轮。升级时运行 `python manage.py migrate` 应用历史表和外链费用字段；此前只在页面内存中的对话无法补录。

外链由后端通过同一个服务端 API Key 调用 DeepSeek Fetch。每轮可整理一条公开 HTTP(S) 域名链接，正文最多取前 6,000 个字符作为资料。每次成功返回正文的抓取费为 ¥0.005，模型 Token 另计，已知金额会计入今日用量。 [DeepSeek Fetch API](https://api-docs.deepseek.com/zh-cn/api/fetch/) [DeepSeek 搜索与抓取计费](https://api-docs.deepseek.com/zh-cn/guides/search/)

点 Agent 页面的「今日用量」可查看个人每日额度、已用与剩余 Token，以及人民币费用估算。进行中的请求会暂占 Token，结束后按结算结果更新。日期与额度采用 Django 后端配置的时区。`GET /api/v1/assistant/usage` 仅向已登录并验证邮箱的账号返回本人用量。

模型费用按每次调用的输入缓存命中、未命中和输出用量保存峰闲两档公开价格的估算值。缺少计费明细的请求仍计入额度并单独标记，估算金额汇总已知费用。实际账单以 DeepSeek 为准。 [DeepSeek 人民币定价](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)

对话使用 `POST /api/v1/assistant/chat`，可选 `thinking` 字段控制该轮思考。SSE 的 `progress` 传处理步骤，`reasoning` 传思考增量，`delta` 传回复增量，`sources` 传来源，`action_proposal` 传待确认操作，`done` 标记模式和用量，完整回复的 `done.html` 由 Django 清洗后提供，`error` 说明失败。写入走 `POST /api/v1/assistant/actions/{id}/confirm`，后端复核用户、归属、版本和过期时间。 [DeepSeek 工具调用](https://api-docs.deepseek.com/guides/tool_calls/)

## 本地检查

```powershell
corepack pnpm --dir frontend --filter @shiro/web exec eslint src
corepack pnpm --dir frontend --filter @shiro/web exec prettier --check "src/**/*.{ts,tsx,css}"
corepack pnpm --dir frontend --filter @shiro/web run build
corepack pnpm --dir frontend --filter @shiro/web exec vitest run
```

在 `backend` 目录运行以下命令，数据库容器保持启动。账户测试由 pytest 在独立的 PostgreSQL 测试库执行。`BLOG_TEST_DATABASE=1` 额外启用对当前开发数据库的就绪检查。

```powershell
uv sync --locked
uv run --locked --env-file ../.env ruff check . ../scripts/check-source-lines.py
uv run --locked --env-file ../.env ruff format --check . ../scripts/check-source-lines.py
uv run --locked --env-file ../.env python ../scripts/check-source-lines.py
uv run --locked --env-file ../.env python manage.py check
uv run --locked --env-file ../.env python manage.py makemigrations --check --dry-run
$env:BLOG_TEST_DATABASE = '1'
uv run --locked --env-file ../.env pytest -q
Remove-Item Env:BLOG_TEST_DATABASE
```

GitHub Actions 的本地等效检查定义在 [.github/workflows/ci.yml](.github/workflows/ci.yml)。核心验证覆盖账号和内容权限、发布审核与版本、Agent 流式响应、跨账号隔离、重复确认、预算耗尽及上游失败。常规 AI 测试使用模拟上游，真实 DeepSeek 调用可单独验收。

## 生产部署

项目按 2 核 2 GiB 的 Ubuntu ECS 规划。GitHub Actions 的 [Build ECS frontend](.github/workflows/ecs-build.yml) 在 Linux x64 上构建 Shiro，并上传 `exceptian-web-linux-x64`。在运行记录的 Artifacts 区域下载压缩包和校验文件。服务器解包后以 Node.js 24 运行 `apps/web/server.js`。在 ECS 上运行 Node.js、Django ASGI、PostgreSQL 和 Nginx，应用发布由站主执行。

1. **配置生产环境。** 从 [配置示例](.env.example)了解变量，在服务器创建独立环境文件。设置 `DJANGO_DEBUG=0`、独立的 `DJANGO_SECRET_KEY` 与数据库密码、正式域名的 `DJANGO_ALLOWED_HOSTS` 和 HTTPS 的 `BLOG_FRONTEND_ORIGIN`。把 `BLOG_MEDIA_ROOT` 与 `DJANGO_STATIC_ROOT` 指向独立目录。DeepSeek Key 放在服务器端。
2. **启动数据库并建表。** 用 `docker compose -p exceptian-production up -d --wait database` 启动 PostgreSQL。在 `backend` 运行 `uv sync --locked --no-dev`，然后用生产环境文件执行 `manage.py migrate`、`manage.py collectstatic --noinput` 和 `manage.py createsuperuser`。正式站从空库起步，演示账号由本地初始化命令单独创建。
3. **启动 Web 进程。** Django 和 Next.js 监听本机地址，Nginx 提供 HTTPS。将后台、认证与业务 API 交给 Django，其余站点页面交给 Next.js。Agent SSE 路径关闭代理缓冲。只从受信任的反向代理接收客户端 IP。Ubuntu 上的「服务器状态」页面可用于观察上线后的资源使用。
4. **检查后再开放。** 依次确认 `/healthz`、`/readyz`、首页、后台登录、发文、图片上传和 Agent 流式回复。定时发帖由站主验证来源和内容后再启用。

### 配置生产邮件

站长可在 Django 后台「运维 → 邮件服务」保存 SMTP 草稿、向自己的管理员邮箱发送测试邮件并启用该版本。注册验证及密码重置邮件使用生效配置。页面仅向超级管理员开放。

### 配置模型

在「运维 → 模型服务」设置关闭、演示或 DeepSeek 模式以及对话模型。测试 DeepSeek 模式会发起一次小额模型请求。启用后，新对话与定时发布使用生效配置。联网新闻继续使用支持原生搜索的模型，并共用生效的 DeepSeek 密钥。原有 Agent 暂停开关和用量限制仍然生效。

### 首次启用后台配置

升级时先安装锁定依赖、执行数据库迁移，再重启 Django 和已有的定时发布服务。ECS 在 `BLOG_INTEGRATION_KEY` 中配置一次独立的 URL 安全 Base64 Fernet 密钥。密钥应与环境文件一同安全备份，恢复数据库时需要同一个密钥。操作示例：

```bash
cd /opt/exceptian/app
if ! grep -q '^BLOG_INTEGRATION_KEY=.' .env; then
  umask 077
  printf '\nBLOG_INTEGRATION_KEY=%s\n' "$(openssl rand -base64 32 | tr '/+' '_-')" >> .env
fi
```

尚无生效版本时沿用环境变量。SMTP 的环境变量为 `BLOG_SMTP_HOST`、`BLOG_SMTP_USER` 和 `BLOG_SMTP_PASSWORD`，默认使用隐式 TLS（`BLOG_SMTP_SECURITY=ssl`，端口 465）。如果服务商要求 STARTTLS，设 `BLOG_SMTP_SECURITY=starttls`，默认端口为 587。可用 `BLOG_SMTP_PORT` 覆盖端口，或用 `BLOG_SMTP_FROM` 指定发件人。

启用发信后，用一个你可以收信的测试邮箱注册，确认能收到邮件、打开正式域名的验证链接并成功登录。此前注册但未完成验证的账号，可以在发信恢复后重新登录以请求验证邮件。生产环境需要可用的后台发信配置或完整的 SMTP 环境变量才能开放注册。调试模式默认使用终端或开发邮件文件。

常用配置按用途划分：

| 配置项 | 用途 |
| --- | --- |
| `POSTGRES_DB`、`POSTGRES_USER`、`POSTGRES_PASSWORD`、`POSTGRES_HOST`、`POSTGRES_PORT` | PostgreSQL 连接与 Compose 初始化 |
| `DJANGO_SECRET_KEY`、`DJANGO_DEBUG`、`DJANGO_ALLOWED_HOSTS`、`BLOG_FRONTEND_ORIGIN` | 会话、允许访问的域名、CSRF 与链接生成 |
| `DJANGO_INTERNAL_ORIGIN` | Next.js 到 Django 的内部地址，默认 `http://127.0.0.1:8000` |
| `BLOG_MEDIA_ROOT`、`DJANGO_STATIC_ROOT` | 持久化图片与收集后的静态资源 |
| `BLOG_ASSISTANT_MODE`、`DEEPSEEK_API_KEY`、`DEEPSEEK_MODEL` | 演示、真实模型或关闭，模型密钥由 Django 持有 |
| `BLOG_LAUNCH_DATE`、`BLOG_TRUSTED_PROXY_IPS` | 建站日期与受信任的代理地址 |

升级前备份 PostgreSQL 和图片目录，保留上一版 Web 发布产物。先核对迁移再切换应用版本，有数据结构变更时按目标迁移和备份选择恢复路径。

## 上游与许可

前端基于 [Shiro 6.6.7](https://github.com/Innei/Shiro/tree/891bb24cd59aff7c9baaf4d9a3579ca4275da3b7)，其 [AGPL 许可证](frontend/LICENSE)与 [附加条款](frontend/ADDITIONAL_TERMS.md)随代码保留。Agent 界面中使用的 Beautiful UI 组件及适配记录见 [组件来源与说明](frontend/apps/web/src/features/assistant/BEAUTIFUL-UI.md)。

公开作者主页使用 `/people/<public_id>`。用户在账号设置管理头像、简介显示、社交链接和代表作。已有简介默认不公开。`GET /api/v1/authors/<public_id>` 仅返回有效作者的公开资料和已发布作品信息。`github_url` 和 `website_url` 保留原来的字段，其他平台由 `social_links` 保存。更新资料时若传入 `social_links`，该对象替换整组扩展平台链接。省略该字段会保留原值。公开列表可用 `author` 筛选作品并为编辑器提供置顶候选。头像复用现有图片上传及大小限制，头像被移除后，公开媒体接口按剩余引用重新判断是否可读。上线前通过 `migrate` 新增个人资料字段。

公开作品列表和详情返回 `author_avatar_url`。它是有效作者本人持有的站内头像地址，没有可公开的头像时返回空字符串。首页近期文章、项目和发布动态可直接显示昵称和头像，悬停后再加载作者资料卡。

业务 OpenAPI 可从 [本地模式入口](http://127.0.0.1:8000/api/schema) 获取。接口变更时，从项目根目录运行以下命令验证并导出契约。

```powershell
New-Item -ItemType Directory -Path .local -Force | Out-Null
Push-Location backend
try {
    uv run --locked --env-file ../.env python manage.py spectacular --format openapi-json --file ../.local/site-schema.json --validate --fail-on-warn
} finally {
    Pop-Location
}
```
