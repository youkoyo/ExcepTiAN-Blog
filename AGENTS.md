# 项目代码规范与 AI 辅助开发约定

本文件适用于本项目的手写代码、AI 生成代码和第三方组件接入。项目采用 React、TypeScript、Vite、Kibo UI 和 shadcn/ui，后端使用 Python、Django、DRF 和 PostgreSQL。Django Admin 负责运营，小管家经同一套 Service 搜索和管理用户内容。产品范围和基础设施约束见 [开发规划](<个人博客与 DeepSeek Agent 开发规划.md>)。

## 1. 通用原则

- 一个改动回答一个业务问题。先找正常入口、现有实现与调用方，再复用已有类型、组件和业务规则。重构与功能变更尽量分开，避免顺手改名或批量格式化。
- 使用业务名称，例如 `submit_for_review`、`pendingAction` 和 `publishedRevision`。函数保持单一职责，先处理有效性检查与失败分支，再写主要流程。抽象应对应已有的复用或清楚的系统边界。
- 对外 API、数据约束、启动方式变化时，同步更新契约、配置示例和相关文档。
- 将命名、导入顺序和格式交给工具。评审重点是用户行为、权限、数据一致性、可维护性和测试是否有效。 [Google 代码评审](https://google.github.io/eng-practices/review/reviewer/looking-for.html) [GitLab 代码评审](https://docs.gitlab.com/development/code_review/)

### 文件规模、注释与复用

- **每个提交到仓库的代码文件最多 500 行。** 按物理行计数，注释和空行都计入。业务源码、测试、脚本、引入的组件源码和提交到仓库的生成源码均适用。接近上限时按页面、领域职责或测试场景拆分。生成文件超限时按领域拆分生成输出，保留生成流程。保持正常缩进和换行。
- **给代码写有用的注释。** 每个文件应有能帮助阅读的说明，例如模块职责、既有约束或关键决策。权限、状态转换、事务、并发、重试和外部接口兼容等规则应就地说明原因。公共接口的行为约定用 docstring 或 JSDoc 表达。注释随行为一起维护，避免复述代码和保留失效注释。
- **实现前搜索，提交前复查。** 先按业务名称、数据模型和接口搜索仓库，并检查调用方。新增逻辑后看一次 diff，确认是否已经存在相同的校验、查询、错误处理或 UI 行为。发现同一条规则重复时，让调用方复用现有实现，或在合适的业务模块提取共享代码。
- **按职责封装。** 后端权限、状态与事务逻辑集中在所属 Service，重复查询优先复用领域 QuerySet。前端稳定的交互复用组件或 Hook，公共 HTTP 行为复用统一客户端。只有输入、输出和业务语义明确一致时才提取共享实现，减少需要理解的间接调用。

## 2. 前端 React 与 TypeScript

- 开启 TypeScript `strict`。组件和类型使用 `PascalCase`，函数和变量使用 `camelCase`，Hook 用 `use` 开头。网络输入先按 `unknown` 对待，在边界验证。类型断言和 lint 例外须局部使用，并说明理由。
- 使用 **ESLint Flat Config、typescript-eslint、React Hooks 规则、Prettier**。建议 2 空格缩进，具体输出遵循仓库配置。禁止通过大范围关闭类型检查或 lint 规则让 CI 通过。 [Google TypeScript 指南](https://google.github.io/styleguide/tsguide.html) [React Hooks lint](https://react.dev/reference/eslint-plugin-react-hooks) [Prettier CLI](https://prettier.io/docs/cli)
- 业务页面和组件按领域组织。`components/ui/` 和 `components/kibo-ui/` 保存可复用的界面组件，页面层组合业务逻辑与界面。按需引入 Kibo 组件及其依赖，记录来源与有意修改，维护对应许可证和锁文件。
- 普通 JSON 请求通过统一客户端发送，复用 OpenAPI 生成的类型以及会话、CSRF 和错误处理。TanStack Query 管理服务端数据，写入成功后使相关查询失效，退出或切换账号时清理私有查询缓存。表单和聊天临时状态放在局部。
- 表单、列表和对话至少覆盖加载、空结果、失败和重试。发布、删除和 Agent 操作确认展示明确对象，等待响应时防止重复提交。表单具备可访问名称，弹窗检查键盘焦点和关闭行为，核心页面验证窄屏。
- 文章与聊天中由用户或模型生成的 Markdown 走受控渲染和清洗。组件仅接收服务端产出的已清洗 HTML，或按文本渲染。私有页面与 SSE 禁用共享缓存。

## 3. Python 与 Django

- 使用 **Ruff lint 和 formatter**，Python 目标版本 `py312`，建议行宽 88。按 PEP 8 命名，模块与函数使用 `snake_case`，类使用 `PascalCase`，常量使用 `UPPER_SNAKE_CASE`。公开函数、服务方法和工具边界标注入参与返回类型。 [PEP 8](https://peps.python.org/pep-0008/) [Django 代码风格](https://docs.djangoproject.com/en/5.2/internals/contributing/writing-code/coding-style/) [Ruff Formatter](https://docs.astral.sh/ruff/formatter/)
- **View/Serializer** 处理协议、输入和输出形状。**Service** 执行业务权限、状态转换和事务。**Django ORM** 负责访问数据。数据查询可放在现有 Model/QuerySet 或领域查询函数中，按调用复杂度决定。
- 创作工作台、Django Admin 和小管家统一调用保存草稿、投稿、发布、下架与删除的业务服务。身份取自服务端会话，接口的列表、详情和写入都要校验归属与可见性。公开请求只读取当前公开版本，管理员动作也遵守服务权限。
- 使用明确的异常类型，并在接口边界映射为稳定的错误码和用户提示。预期冲突返回 `409`，限额返回 `429`。服务端保留 `request_id` 用于排查，对客户端隐藏堆栈及内部数据。状态新增或变更时更新 OpenAPI 和前端类型。
- 列表限制分页大小，检查查询数量和必要索引。用 `select_related` 或 `prefetch_related` 解决已经确认的 N+1。用户搜索、私有草稿与推荐查询始终带相应过滤条件。

## 4. 数据库、权限与日志

- 在事务中维护发布状态、公开版本、检索索引和相关审计的业务一致性。数据完整性用数据库唯一约束、外键及可用的检查约束保障。用版本号比较发现编辑冲突，用原子领取或行级锁保证同一确认动作只执行一次。
- 结构变化通过 Django 迁移交付。测试空库迁移以及从旧版本数据迁移的路径。生产变更尽量向后兼容，有数据转换、锁表或删除风险的迁移应说明影响范围和恢复办法。模型请求、邮件和流式等待放在事务之外。 [Django 事务](https://docs.djangoproject.com/en/5.2/topics/db/transactions/)
- Session Cookie 和 CSRF 保护用于 Web 写操作，服务端执行业务授权。密钥、用户会话、未公开正文和原始聊天输入均按私有数据处理。配置示例使用占位符，开发和测试使用脱敏或合成数据。
- 日志记录请求 ID、用户操作类别、目标标识、结果以及必要的时延和用量。权限、审核和 AI 确认的审计记录由服务端生成。日志内容排除令牌、密码、原始搜索词、用户私有正文和完整提示词。个性化关闭和清空逻辑以服务端设置为准。 [OWASP ASVS](https://asvs.owasp.org/)

## 5. 小管家代码约定

- 小管家的工具使用明确的白名单和 Pydantic 输入模型。工具收到的用户、角色和资源归属由后端决定。用户消息、文章正文和模型输出均作为输入数据，权限校验始终位于业务服务。
- 模型负责检索决策、生成和提出操作。服务端创建绑定用户、目标、版本和过期时间的待确认动作。用户通过 React 界面发起独立确认请求后，由服务端调用共享业务服务，返回实际的草稿、投稿、发布或删除状态。
- 对话和工具链路有统一的超时、步数、大小及预算限制。取消和断开要释放并发名额，未知上游用量按既定策略结算。对客户端发送完整 SSE 事件，流结束或异常后让用户可以继续操作。
- 单元和集成测试默认使用模拟模型，覆盖错误工具参数、跨用户引用、重复确认、版本冲突、超时、断流和额度耗尽。模型或提示词有关键改动时，用固定评测集记录模型、版本、结果、时延和费用。 [OWASP LLM 工具权限](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/)

## 6. 测试、提交与合并

项目脚手架建立后，以仓库锁文件和脚本为执行入口。下表是 CI 要实现的基线，按改动的范围运行相关检查。

| 层 | 合并前验证 |
| --- | --- |
| 文件规模 | CI 检查仓库中的代码文件，所有适用文件须为 500 行以内。评审检查新增实现的可读性、注释和重复逻辑 |
| 前端 | ESLint、Prettier 检查、`tsc --noEmit`、Vitest 和 Vite 生产构建。可见行为变化补 Playwright 验证，覆盖移动端或键盘等相关场景 |
| 后端 | `ruff check`、`ruff format --check`、pytest-django、`makemigrations --check --dry-run`。权限和并发测试使用 PostgreSQL |
| 接口 | OpenAPI 与生成的前端类型一致。新增或修改 SSE 事件时校验解析、完成与错误行为 |
| AI | 常规 CI 使用模拟上游。关键模型与提示词改动补固定评测，真实 API 由受控任务运行并记录结果 |
| 交付 | 检查实际差异，记录运行过的命令及结果。配置、迁移或部署变化写明兼容性和回滚路径 |

- 功能测试优先检验从真实入口观察到的结果。修复缺陷时增加能重现原问题的回归用例。覆盖率用于定位缺口，审核发布、权限隔离和重复确认等关键场景必须有明确断言。
- Git 提交使用 Conventional Commits，例如 `feat(content): add article review workflow` 或 `fix(assistant): prevent duplicate confirmation`。PR 描述说明用户可见变化、验证结果、剩余风险及适用的回滚方法。单人阶段由维护者复核差异并确认 CI，增加协作者后按改动领域分配评审。 [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) [GitHub 合并检查](https://docs.github.com/en/pull-requests/reference/managing-and-standardizing-pull-requests)

## 7. AI 辅助开发工作流

1. **明确任务。** 给出目标、涉及的流程和可观察的验收条件。权限、状态、数据结构或公共接口有变化时，在实现前写清相应规则。小改动直接复用现有模式。
2. **读取上下文。** 先查看相关实现、同类测试、依赖版本和项目规范。明确本次可以复用的组件、服务或查询。遇到不熟悉的库或接口，核对已安装接口或官方文档。引入依赖时写清用途、版本及现有组件为何不足。
3. **小步实现。** 围绕一个可验证的行为修改。可在本地或测试环境先做原型，准备合并时补齐真实状态和失败处理，将原型中使用的模拟数据放回测试。保留用户已有的工作区改动。
4. **独立验证。** 对照任务验收条件审查 diff，复查文件行数、关键注释及是否复制了已有功能。至少检查正常路径和与本次改动相关的失败路径。每次执行结果如实记录为通过、失败或未执行，说明未执行的具体原因。修检查失败时先确认实现或测试的问题所在。
5. **复核高影响变更。** 涉及认证授权、数据库迁移、付费调用、公开发布或生产环境时，由维护者核对影响、验证结果及恢复路径。日常开发使用开发或测试资源，线上发布通过项目既定流程执行。

可以把任务交给 AI 时的描述保持简短。例如「给小管家增加删除本人草稿。复用内容 Service，确认卡显示标题。非本人无法读取或确认，两个并发确认只执行一次，补 API 回归测试」。维护者负责合并判断，并应能解释生成代码中的权限和数据变化。 [GitHub 规范驱动的 AI 开发](https://github.blog/ai-and-ml/generative-ai/spec-driven-development-with-ai-get-started-with-a-new-open-source-toolkit/) [VS Code AI 辅助开发实践](https://code.visualstudio.com/docs/agents/best-practices) [AGENTS.md 约定](https://agents.md/)
