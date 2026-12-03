# 动态个人博客与 DeepSeek 用户小管家开发规划

2026 年 11 月 28 日

项目定位为 **有账户、内容管理和运营后台的动态个人博客**，用于投递 AI 应用开发岗和 AI 全栈开发岗。项目先跑通注册登录、文章与项目管理、评论与收藏、审核发布，再把 DeepSeek 小管家接入登录后的用户中心。面试时可以展示从前端、Python API、数据库、权限，到 Agent 调用同一套业务能力的完整流程。

**首版前端采用 React 19.3 + TypeScript 5.9 + Vite 8.4，优先使用 Kibo UI，底层搭配 shadcn/ui 和 Tailwind CSS。** 服务端采用 Python 3.12 + Django 5.2 LTS + DRF 3.18、PostgreSQL 16 + psycopg 3、DeepSeek `deepseek-flash`。部署使用现有阿里云 2 核 2 GB 主机。Nginx 提供前端资源和 HTTPS，Python 处理实时业务请求，模型推理由 DeepSeek 承担。

## 1. 产品功能与用户角色

| 区域 | 必须打通的路径 |
| --- | --- |
| 公开站点 | 首页、文章列表和详情、项目案例、关于与联系方式。按标签过滤、关键词搜索和分页，展示已审核评论 |
| 账户 | 邮箱注册与验证、登录退出、密码重置。用户可以改资料、管理收藏和阅读清单、管理个性化推荐偏好，发评论并修改或删除自己的评论 |
| 创作工作台 `/studio` | 已验证用户可写 Markdown 草稿、预览、编辑、删除和提交审核。用户可下架自己的文章，为已发布内容提交修订 |
| 管理后台 `/admin` | 管理用户和角色、审核发布与下架内容、审核或隐藏评论、管理标签，查看关键操作记录和 AI 用量，按需暂停 Agent |
| 用户小管家 `/app/assistant` | 自然语言搜索公开文章和项目，查阅本人内容。协助新建、修改、提交发布、下架或删除本人内容，根据本人站内搜索与已发表内容给出推荐 |

首版采用 **已验证的注册用户可投稿** 的模式。用户管理自己的文章、资料、评论、收藏和清单。编辑审核文章和评论，具有发布权限的账号可按发布规则直接发布，管理员管理用户、授权和站点设置。站主维护首页展示的精选内容和作品案例。工作台和小管家共用后端的角色、归属和发布状态检查。

内容状态采用 **草稿 → 待审核 → 已发布 → 已下架**。审核退回时写明原因。作者可以编辑和软删除自己的草稿。修改已发布文章时生成一份待审修订，审核通过后切换公开版本。作者可以主动下架并软删除自己的发布内容。发布、换版和下架完成后，公开页面、搜索和推荐只使用当前有效的公开版本。

保留移动端布局、基础 SEO、RSS、站点地图和 404。首版使用同一套 React 前端，优先交付可用的读写流程。公开文章如果需要稳定的首屏 HTML、分享卡片和搜索引擎收录，可以用 Django 模板服务端渲染公开文章详情，复用同一个公开内容查询。首版可先用仓库内的封面资源，媒体上传或对象存储按实际需要加入。

## 2. 技术选型与取舍

### 前端与构建

| 用途 | 选型和落点 |
| --- | --- |
| 页面与路由 | **React 19.3 + TypeScript 5.9 + React Router 8.5**。使用 `BrowserRouter` 与路由懒加载。公开页、创作工作台和用户中心共用一套 React 应用。CI 用 `tsc --noEmit` 检查类型。 [React 版本](https://react.dev/versions) [React Router Vite 安装](https://reactrouter.com/start/declarative/installation) |
| UI 组件与主题 | **Kibo UI + shadcn/ui（Radix）+ Tailwind CSS 4**。用 shadcn/ui 的 CSS 变量模式管理颜色、圆角和交互状态。初始化时显式选择 Radix，以匹配 Kibo 组件用到的 `asChild` 等接口。按需引入 Kibo 组件源码，提交源码及依赖锁文件。博客和作品页自行设计正文、标题和列表排版，使用同一套配色。 [Kibo UI 安装](https://www.kibo-ui.com/docs/setup) [shadcn/ui 的 Radix 选项](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default) [Tailwind Vite 插件](https://tailwindcss.com/docs/installation/using-vite) |
| 组件落点 | 工作台优先用 Kibo **Table** 和 **Combobox** 实现文章列表、标签筛选和同名草稿选择，分页由 DRF 接口处理。小管家用 shadcn/ui 的输入框与 `Dialog` 或 `AlertDialog` 展示发布和删除确认，复用同一套主题。技术文章中的交互式代码示例优先用 Kibo **Code Block**。首个开发迭代将所选 Kibo 组件接入 Vite，验证生产构建及手机端交互。 [Kibo Table](https://www.kibo-ui.com/components/table) [Kibo Combobox](https://www.kibo-ui.com/components/combobox) [Kibo Code Block](https://www.kibo-ui.com/components/code-block) |
| 请求与状态 | `fetch` 统一处理同域会话、CSRF、错误和请求 ID。TanStack React Query 5 管理列表、详情、当前用户、表单写入后的缓存失效。编辑器与对话状态放在组件或 Hook，退出时清空账号相关查询缓存。 [TanStack React Query](https://tanstack.com/query/v5/docs/framework/react/overview) |
| 写作和预览 | 使用 Markdown 文本编辑器。前端防抖调用预览接口，预览、正式发布和 Agent 生成的 Markdown 走同一套后端渲染和清洗。优先验证保存、预览和版本冲突处理，富文本工具栏按写作需求评估。 |
| API 类型和流 | `drf-spectacular` 导出 OpenAPI，`openapi-typescript` 生成 JSON 接口的 TS 类型。聊天使用 POST `fetch`、`AbortController` 和 `eventsource-parser`，对 `delta`、`sources`、`action_proposal`、`done`、`error` 建立单独的事件类型和测试。 [DRF OpenAPI](https://drf-spectacular.readthedocs.io/en/latest/readme.html) [OpenAPI TypeScript](https://openapi-ts.dev/introduction) [SSE 解析器](https://github.com/rexxars/eventsource-parser) |
| 构建与生产 | **Node.js 24 LTS + Vite 8.4 + `@vitejs/plugin-react` 6 + npm**。`.node-version` 和 `package-lock.json` 纳入版本控制，CI 用 `npm ci`。`dist` 由 Nginx 直接提供，生产无需常驻 Node 进程。 [Node.js 版本周期](https://nodejs.org/en/about/previous-releases) [Vite 维护版本](https://vite.dev/releases#supported-versions) [Vite React 插件](https://vite.dev/blog/announcing-vite8#vitejs-plugin-react-v6) |

### Python 后端与数据边界

| 用途 | 选型和落点 |
| --- | --- |
| Python API | **Python 3.12 + Django 5.2 LTS + DRF 3.18**。DRF 处理普通 JSON 接口、Serializer 和权限。模块按 `accounts`、`content`、`engagement`、`assistant` 划分，在一个应用部署。开工用各版本线的稳定补丁，由锁文件固定。 [Django 生命周期](https://www.djangoproject.com/download/) [DRF 兼容性](https://www.django-rest-framework.org/#requirements) [DRF 发布记录](https://www.django-rest-framework.org/community/release-notes/#318x-series) |
| 管理后台 UI | **Django Admin + `django-unfold` 0.110.x**。Django Admin 提供模型管理、用户组和权限，Unfold 提供后台布局、筛选和操作界面。首版定制待审核文章和评论列表、审核与下架操作、用户和角色管理、AI 用量与审计查询。审核动作调用共享 Service。Unfold 由 Django 渲染，资源与 Django Admin 一起通过 `collectstatic` 部署。 [Django Admin](https://docs.djangoproject.com/en/5.2/ref/contrib/admin/) [Unfold 安装与 ModelAdmin](https://unfoldadmin.com/docs/installation/quickstart/) [Unfold 版本兼容](https://pypi.org/project/django-unfold/0.110.1/) |
| 身份认证 | Django Auth + `django-allauth[headless]`。同域 Session Cookie，写请求携带 CSRF token。邮箱注册、验证、找回密码走 allauth 浏览器接口，生产邮件由 SMTP 服务投递。服务器从会话取得用户和角色。 [allauth 浏览器 API](https://docs.allauth.org/en/latest/headless/openapi-specification/) [DRF 会话认证](https://www.django-rest-framework.org/api-guide/authentication/) |
| 业务层与数据访问 | DRF View/Serializer 校验请求，Service 执行权限、状态转换和事务，Django Model/QuerySet 负责数据访问。工作台、Admin 和 Agent 调用同一套 `save_draft`、`submit_for_review`、`publish_revision`、`delete_content` 等服务。发布和删除通过明确的业务入口执行。 |
| 数据库与驱动 | **PostgreSQL 16 + psycopg 3**，本地、CI 和生产统一版本线。配额、确认动作、文章版本都用 PostgreSQL 事务和约束。对文章作者及状态、公开发布时间、用户与内容关联建索引。数据库连接只在本机开放。 [Django 数据库驱动](https://docs.djangoproject.com/en/5.2/ref/databases/#postgresql-notes) [PostgreSQL 版本周期](https://www.postgresql.org/support/versioning/) |
| 正文处理与依赖 | `markdown-it-py` 解析标题、代码块和正文，禁用原始 HTML，`nh3` 按允许的标签、属性及 URL 协议清洗 HTML。用 `uv`、`pyproject.toml` 和 `uv.lock` 复现环境。CI 用 `uv sync --locked`，生产仅同步运行依赖。 [Markdown 安全设置](https://markdown-it-py.readthedocs.io/en/latest/security.html) [nh3 清洗规则](https://nh3.readthedocs.io/en/latest/) [uv 锁定与同步](https://docs.astral.sh/uv/concepts/projects/sync/) |

FastAPI 能满足 Python API 和异步需求。这里还需要完整账户体系、ORM 迁移、审核和后台，Django 可以在同一个应用中交付这些能力。PostgreSQL 同时承担业务数据和全文索引，方便在同一事务完成发布状态和可搜索内容的更新，也方便本地和 CI 复现生产行为。

### 站内搜索、小管家与推荐

| 能力 | 首版实现与验收 |
| --- | --- |
| 站内搜索 | **jieba 分词 + PostgreSQL 全文检索**。文章标题、标签、摘要和正文分段，写入 `SearchVectorField`，配置 `simple` 和 GIN 索引。搜索时统一对中文分词、中英文技术名词归一化。候选按标题和标签权重、正文相关性排序。较短的词或全文检索无命中时，对标题和标签做有限的包含匹配。公开搜索与本人内容搜索各自先做可见性或归属过滤，再分页。 [jieba](https://github.com/fxsjy/jieba) [Django PostgreSQL 全文检索](https://docs.djangoproject.com/en/5.2/ref/contrib/postgres/search/) |
| 发布与搜索一致性 | 分段、预览和分词可在待审修订阶段生成。发布事务校验预期版本，切换公开修订和对应的可检索段落。下架后公开查询立即排除该文章。用发布、换版、下架和不同账号的用例验证搜索能看到正确版本。 |
| 模型与流式编排 | `openai` Python SDK 的 `AsyncOpenAI` 连接 DeepSeek 的兼容接口，模型 `deepseek-flash` 由环境变量配置。Django ASGI 原生视图用异步迭代器输出 SSE，工具参数用 Pydantic 2 校验。`assistant` 模块负责组装工具调用、限步和引用，对话结束只生成待确认动作。写入在单独的 JSON 确认请求执行。 [DeepSeek 工具调用](https://api-docs.deepseek.com/guides/tool_calls/) [Django 流式响应](https://docs.djangoproject.com/en/5.2/ref/request-response/#streaminghttpresponse-objects) |
| 个性化推荐 | `UserInterest` 记录用户、主题、分值和时间。只对已开启个性化的用户更新。站内搜索高相关命中主题起始加 1 分，每篇本人文章首次发布的主题加 2 分；可按 30 天半衰期衰减，限制同一主题单日累积。按主题匹配分和时效给公开内容排序，返回命中主题作为理由。用两类相反兴趣的固定样本验证区分度，以及关闭、清空后能回到近期文章。 |
| 后续选型触发条件 | 按固定题集报告搜索 Hit@5、空结果率和时延。短词或相似词漏召回突出时评估 `pg_trgm`。同义转述问题持续失分时评估远程 Embedding 加 pgvector。待处理任务出现跨请求恢复需求时，再比较队列或 LangGraph。 [PostgreSQL pg_trgm](https://www.postgresql.org/docs/16/pgtrgm.html) [pgvector](https://github.com/pgvector/pgvector) |

### 开发、测试与单机部署

- 本地开发可用 Docker Compose 单独启动 PostgreSQL 16，通过 Vite 启动 React 前端，并启动 Django。Vite 将 `/api/` 和 `/_allauth/` 代理到 Django，维持与生产一致的同域 Cookie 和 CSRF 流程。
- CI 用 GitHub Actions 运行 `tsc --noEmit`、Vitest、Vite 构建、Ruff、pytest-django 和 Playwright。PostgreSQL 使用临时实例。常规 CI 模拟 DeepSeek 流和工具结果，真实请求走有预算的手动评测。CI 验证迁移一致性、OpenAPI 类型是否过期、普通用户越权是否被拒，以及并发确认是否只提交一次。
- 生产按 **Nginx + systemd + Uvicorn 1 worker + PostgreSQL 16** 部署。Nginx 将 `/api/`、`/_allauth/` 和 `/admin/` 转给 Django，分别提供 Vite 产物与 `collectstatic` 收集的 Admin 资源。SSE 路由关闭代理缓冲，HTML 回退只应用于前端页面。应用监听回环地址，运行账号与数据库迁移账号按用途授权。优先使用现有 Linux 的受支持软件包；如果服务器是 Ubuntu 24.04，可以直接用发行版的 PostgreSQL 16。服务器系统和已有进程仍须盘点。 [Ubuntu 软件包](https://packages.ubuntu.com/noble/postgresql-16) [Nginx 代理](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)

## 3. 架构、数据与接口

```mermaid
flowchart LR
    B[浏览器] --> N[Nginx HTTPS]
    N --> F[React 前端资源]
    N --> D[Django ASGI 单 worker]
    D --> R[业务 API 与管理后台]
    D --> A[用户小管家]
    R --> P[(PostgreSQL)]
    A -->|查询与确认走同一业务服务| R
    A <-->|异步模型调用| M[DeepSeek API]
```

| 业务域 | 数据与约束 |
| --- | --- |
| 账户和权限 | 创建首个迁移前定义基于 `AbstractUser` 的自定义用户模型。账号标识唯一，按用户组和具名权限授权。管理员账号单独分配，普通用户无法授予自己权限 |
| 内容 | `Content`、`ContentRevision`、`Tag`、`ContentSection`。内容类型区分文章和项目。`Content` 记录作者、公开版本和删除状态。草稿、待审修订与公开版本分开读取。写入比较版本号，冲突返回 409。发布状态、公开版本与可检索段落在同一事务更新 |
| 用户互动 | `Comment` 有作者和审核状态，已通过的评论被编辑后重新进入审核。`Bookmark`、`ReadingListItem` 按用户与内容做唯一约束。列表按当前会话用户过滤，取消收藏和重复提交都可安全重试，下架内容从公开结果和推荐中移除 |
| 小管家 | `AssistantUsage` 保存账号用量与日配额，`PendingAction` 保存绑定用户、动作、目标、预期版本和有效期的确认项。首版对话保留在当前页面，待确认内容按需要短期保存，并在完成或过期后清理正文 |
| 个性化 | `UserInterest` 按用户与主题积累兴趣分值。使用站内搜索命中的主题和本人已发表文章的标签。推荐记录与身份绑定，用户可以关闭并清空兴趣记录 |
| 审计 | 记录操作者、动作、目标、时间和结果，至少覆盖权限变更、发布下架、评论审核和 Agent 确认写入。会话文本、密码、令牌不进入业务日志 |

| 接口示例 | 访问规则 |
| --- | --- |
| `GET /api/v1/contents`、`GET /api/v1/contents/{slug}` | 公开读接口，按文章或项目类型筛选，复用关键词、标签和分页，仅返回已发布内容 |
| `GET/POST /api/v1/studio/contents`、`GET/PATCH/DELETE /api/v1/studio/contents/{id}`、`POST /api/v1/studio/contents/{id}/transitions` | 按作者与状态限制查询、创建、修改和删除。提交审核和发布走状态转换，后台共用业务规则 |
| `GET/PATCH /api/v1/me/profile`、`GET /api/v1/me/library`、`PATCH /api/v1/me/library/{content_id}` | 使用服务端当前用户。会话复用 allauth，书签和阅读状态由同一个清单接口返回和更新 |
| `POST /api/v1/assistant/chat` | 已验证账号、启用状态和配额检查通过后开始流。事件含 `delta`、`sources`、`action_proposal`、`done`、`error` |
| `POST /api/v1/assistant/actions/{id}/confirm` | 普通 JSON 请求。重新校验用户、归属、权限、有效期与内容版本。事务内执行草稿、发布、下架、删除或清单操作，同时记录审计。重复确认返回原结果 |
| `GET /api/v1/me/recommendations`、`GET/PATCH /api/v1/me/preferences`、`DELETE /api/v1/me/interests` | 获取当前用户的推荐和兴趣设置。关闭个性化后返回近期公开内容，清空兴趣使用独立操作 |

JSON API 用 OpenAPI 记录请求、响应及错误码，SSE 另写事件结构和取消语义。DRF 列表和详情均按权限过滤，创建时由服务端设置所有者。授权或审核规则由服务函数或查询统一复用，Admin 批量动作、作者工作台和 Agent 都走同一规则。 [DRF 对象权限与列表限制](https://www.django-rest-framework.org/api-guide/permissions/)

## 4. 用户小管家

用户可以说「搜一下本站讲 Django ORM 的内容，再基于这两篇帮我起草一篇学习笔记」。小管家先返回两篇站内文章，再给出带引用的草稿和操作卡片。用户可用对话完善草稿，并在预览后确认保存或提交发布。之后也可通过对话修改或删除本人内容，在工作台看到同一份数据。

1. **搜索与读取。** `search_public_content` 按关键词、标签和内容类型查公开文章及项目，并返回可点开的链接。`search_my_content` 和 `get_my_content` 根据当前会话读取本人草稿及文章。同名时展示候选内容。服务端限定范围和返回量，对模型只提供完成任务所需的内容。私有草稿参与生成前提示其选中片段会发给 DeepSeek。文章和模型输出均按不可信输入处理。
2. **创作与发布。** 模型生成待确认动作，前端卡片显示目标内容、新正文或修改差异。发布操作按本人角色分流到提交审核或直接发布，界面显示实际状态。对已公开内容的修改先形成修订，已公开内容的删除会先撤下再软删除。确认请求重新检查身份、归属及版本，用短事务和唯一约束防止重复操作。Agent 与创作工作台调用同一业务服务。
3. **限制与取消。** 首版每轮最多 3 次模型请求、2 次读工具调用，显式关闭默认思考模式。每用户 1 条在途请求，全站先设 2 条。应用初设 25 秒总时限和 800 token 累计输出上限。网络断开时关闭上游流，释放额度和并发名额。原子预留预算在模型调用前完成，确认写入走独立的短事务。数据库事务和长连接占用需要在压力测试中实测。 [DeepSeek 工具调用](https://api-docs.deepseek.com/guides/tool_calls/) [Django 异步与事务](https://docs.djangoproject.com/en/5.2/topics/async/)
4. **降级。** DeepSeek 超时、限额、关闭或无资料时，以可理解的状态提示用户，并提供普通搜索或收藏入口。Nginx 只在 SSE 路由关闭代理缓冲，超时留有余量，应用统一处理取消。 [Nginx 反向代理](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)

### 个性化推荐

用户开启个性化后，将站内搜索命中的主题和本人已发表内容的标签累积为兴趣。首版只保留主题和必要的时间信息，默认省略原始查询、聊天全文与未发表内容。主题权重随时间衰减，推荐优先匹配近期兴趣，过滤下架内容和用户自己的文章。兴趣不足时展示近期公开内容。

首版由 PostgreSQL 和 Python 规则选出推荐文章。页面可直接展示「因为你最近关注 Django 和数据库」等理由，小管家也可以从这一批候选内容生成阅读顺序。用户能查看推荐理由、对主题选择减少推荐，以及关闭和清空兴趣。这个方案沿用现有的数据库和 Django 进程，推荐请求本身无需调用模型。

评测准备 24 个场景，覆盖站内搜索、内容创建与修改、投稿、下架删除、重复确认、跨用户隔离，以及两位用户获得不同推荐。用固定样本核对公开状态、引用、权限和推荐理由，再记录真实请求的首字时延与每轮 token。面试演示使用测试账号和预置内容。

## 5. 阿里云 2 核 2 GB 部署与容量

假定现有服务器为 Linux，先确认地域、磁盘、带宽、已运行服务和空闲内存。生产常驻 **Nginx + Django/Uvicorn + PostgreSQL**。React 前端构建和评测在开发机或 CI 执行，模型计算由 DeepSeek API 承担。首版计划使用数据库会话、PostgreSQL 配额和 systemd 定时维护，按实际需求再引入 Redis、后台队列和向量服务。

| 项目 | 首次配置和验收值 |
| --- | --- |
| Web 与进程 | Uvicorn 1 worker，systemd 非 root 用户运行并记录资源。按基线调整 CPU 配额和内存限制。静态资源带构建哈希并设置缓存，私有接口和 SSE 使用禁止缓存策略 |
| PostgreSQL | 可用 `shared_buffers=128MB`、`work_mem=2–4MB`、`max_connections=20–30` 作评估起点，预留管理与维护连接。ASGI 关闭 Django 持久连接，必要时使用有上限的连接池。避免在 SSE 等待期间持有事务或长时间占用数据库连接。 [PostgreSQL 资源配置](https://www.postgresql.org/docs/current/runtime-config-resource.html) [Django ASGI 连接建议](https://docs.djangoproject.com/en/5.2/topics/async/) |
| 开支和入口 | Agent 先限制到 2 条并发，每人 1 条，设账号和全站日预算，满额迅速返回 429。注册与登录按 IP 及账号限速。严格限制请求体，登录和找回密码用统一回复避免泄露账号是否存在 |
| 混合压测 | 先从外部机器跑 10 分钟，同时施加普通页面及 API 流量（可从 5 次/秒开始），穿插评论修改与草稿发布，并持续维持 2 条模拟上游的聊天流。再做 10 路聊天突发，检查过量请求被拒且正常请求还能完成。对目标网络单独跑少量真实 DeepSeek 验收 |
| 通过标准 | 全机 `MemAvailable` 目标至少 400 MiB、CPU p95 低于 70%、零 OOM 和意外重启。代表性普通读 API 的 p95 初始目标 ≤ 300 ms，在记录目标网络与数据量后调整。AI 单独记录首字和完成延迟。所有容量数值都是待实测的起点 |

DeepSeek 官方高峰价下，`deepseek-flash` 缓存未命中输入每百万 token ¥2、输出 ¥8。若每次问答跨步骤合计输入 3,000、输出 600 token，1,000 次约 **¥10.80**。按实际用量结算，域名和事务邮件费用另计。 [DeepSeek 模型与价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)

如果实例在中国内地，上线前核对阿里云 ICP 备案条件。对境内公众开放评论及实时 AI 前，按实际业务向接入商及属地主管部门分别确认跟帖评论涉及的真实身份认证、生成式 AI 登记及标识要求。评论和 AI 可独立控制开放，求职演示可先在隔离环境验收。小管家界面说明哪些信息可能发送给 DeepSeek，正式开放前核对开放平台的数据处理规则。 [阿里云 ICP 条件](https://help.aliyun.com/zh/icp-filing/basic-icp-service/user-guide/icp-filing-server-access-information-check) [跟帖评论规定](https://www.cac.gov.cn/2022-11/16/c_1670253725725039.htm) [网信办应用登记公告](https://www.cac.gov.cn/2026-11/20/c_1796918603542950.htm) [生成内容标识办法](https://www.cac.gov.cn/2025-03/14/c_1743654684782215.htm) [DeepSeek 开放平台隐私政策](https://cdn.deepseek.com/policies/zh-CN/deepseek-open-platform-privacy-policy.html)

## 6. 工程交付与验收

项目的前后端、数据库和 AI 辅助开发约定见 [AGENTS.md](AGENTS.md)。

- **代码与测试。** 单仓库管理 `frontend/`、`backend/`、`deploy/`、`evals/`，提交锁文件和 `.env.example`。CI 跑前端类型检查、构建、Ruff、后端测试、数据库迁移一致性检查和 Playwright 核心流程。CI 启用 PostgreSQL 实例验证事务、权限和并发，AI 默认走模拟上游。
- **权限与安全。** 配置邮箱验证、密码重置、Cookie 安全属性、CSRF 和 `DEBUG=False`。管理员入口额外采用 MFA 或受控网络访问，Markdown 内容经过清洗。集成测试覆盖普通用户无法授权、用户之间无法读取或写入对方数据、草稿不可公开、并发重复确认只产生一条记录。 [Django 部署检查](https://docs.djangoproject.com/en/5.2/howto/deployment/checklist/)
- **日志与告警。** 用请求 ID 串起应用与代理日志，记录错误率、业务请求 p95、数据库连接、CPU、内存、AI 费用和限额。管理员可以暂停或恢复 AI。健康检查和业务页面不依赖 DeepSeek。
- **发布与恢复。** CI 以 Git SHA 标识产物，保留上一个稳定版本。迁移上线前备份数据库，优先采用向后兼容的迁移，让应用可回滚。备份加密并保存在主机之外，按期演练恢复。对破坏性迁移单独准备恢复方案，验证用户、内容和收藏记录。 [PostgreSQL pg_dump](https://www.postgresql.org/docs/18/app-pgdump.html)

## 7. 开发顺序与面试交付

逐页任务、依赖和验收方式见 [开发任务计划](开发任务计划.md)。

以单人、有基础 Web 和 Python 经验估算，首版 **57–82 小时**，可安排 **5–7 周**。备案、邮件发件域名审批和原创内容写作时间另计。

| 阶段 | 工时 | 验收 |
| --- | --- | --- |
| 项目与部署骨架 | 4–6 小时 | 前端、Django、Postgres 和 CI 可运行，服务器基线盘点完成 |
| 账户与权限 | 10–14 小时 | 邮箱注册验证、登录、退出、重置密码。访问、修改和角色隔离通过测试 |
| 内容、互动与后台 | 15–20 小时 | 从用户写草稿、审核发布到公开展示跑通。支持修订、删除和下架。评论、收藏和管理员操作可用 |
| 小管家与个性化 | 15–23 小时 | 两种范围的站内搜索、引用、创作与发布操作卡、本人内容增删改查、兴趣推荐及记录清空可用 |
| 工程验收 | 8–11 小时 | 完成 E2E、混合负载与故障测试、备份恢复。固化真实指标和异常处理 |
| 求职材料 | 5–8 小时 | 发布项目页面、README、架构图、权限矩阵、评测结果及 2–3 分钟演示 |

面试展示按这一条主线进行。**用户对话搜索 Django 文章 → 小管家辅助写作并生成修改预览 → 用户确认投稿 → 管理员审核发布 → 用户收到与近期搜索和发文相关的推荐 → 用第二个账号验证内容隔离。** 再展示一次修改冲突、审计记录和负载测试，让面试官看到 AI 工具怎样接入真实业务。公开演示的管理员环节使用录屏或隔离的演示环境。
