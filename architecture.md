# 同序架构

## 0. Scope and Update Triggers

本文覆盖本仓库的 TypeScript CLI、本机工作台、原任务记录、模型适配和受管执行。事实与政策的适用范围见 [Authority Map](AGENTS.md#authority-map)。[产品指南](docs/PRODUCT_GUIDE.md)描述目标和协作机制；这里说明代码怎样实现其中的有限路径。仓库外的运行清单、私人队列、真实模型报告和生产配置不随源码分发，不能从它们曾存在推断本次 checkout 已配置。

入口、候选身份、授权检查、原件格式、恢复方式、模型工具或控制装配改变时，更新相关章节及测试映射。局部文案修改不要求重新审计所有子系统。

## 1. System Purpose

同序帮助项目负责人把 GitHub 候选、验证材料、独立判断和任务协作放在可核对的原记录上。用户能选择项目、查看 Issues/PR 与完整报告、询问受限秘书，并在已配置的任务和权限内启动有限动作。后台负责固定输入、检查前置、发送、保留原件与读回；模型负责其被授予角色的分析或判断。代码合入、软件启用、真实场景验证和本人接受是不同结果。当前不是任意新项目的一条全自动开发链。

## 2. Runtime Entrypoints and Main Flows

正式使用目录见[用户指南](docs/business_user_guide.md#0-documentation-and-interface-entrypoints)；构建与测试命令见 [TESTING](TESTING.md#0-canonical-test-entrypoints)。

| 入口 | 实际调用与输出 |
| --- | --- |
| `src/cli.ts` → `dist/src/cli.js` | `inspect`/`collect` 经 `collector.ts`、`transport.ts` 固定 GitHub 与 Git 材料；`Snapshot` 保存原始响应、候选与交接信息。`inspect` 输出后清理临时目录；`collect` 保留私人包。 |
| 同一 CLI 的 `verify` | `verification.ts` 用已有包、Git 对象与明确测试计划构造固定树；交给 `sandbox.ts` 或明确配置的 `docker-sandbox.ts` 执行，`comparison.ts` 对照样本。 |
| 同一 CLI 的 `queue` | `queue-cli.ts` → `QueueStore` 导入材料、维护原操作与停止状态；普通影子评估不自动派发模型或合并。 |
| `native-cli.ts inspect` | `native-inspection.ts` 在 Linux/bubblewrap 的断网私人现场检查已装 Codex 的元数据协议；不发送模型轮次，不是 macOS 项目秘书的启动入口。 |
| 专用任务与执行 CLI | `task-cli.ts`、`message-cli.ts`、`coordination-cli.ts`、`integration-cli.ts` 等消费各自计划和原记录；接收、修复、发布、合并各有独立入口与前置，不按报告文本执行任意命令。 |
| `workbench-cli.ts` | 读取 `--plan` 指定配置，经 `startWorkbench` 装配 GitHub、项目秘书和可选控制，启动回环 HTTP 服务，提供 `web/workbench/` 静态页面与 JSON 响应。 |
| `workbench-launch.ts` | `--runtime` 读取安装时生成的清单，核源码、构建、页面、提示与计划，再动态导入同一工作台；`--open` 在 macOS 打开浏览器。构建本身不生成或启用安装清单。 |

工作台主流程是：校验计划 → 选择当前 GitHub 账号/仓库 → 筛选该项目原任务 → 读取原记录或调用已装配控制 → 返回结果与缺口。右侧项目秘书走 `ProjectChat` → `BoundedCodexSession`，只在显式提问后发送；追问把已核历史传入新的原生上下文，不声称接管旧会话。旧任务秘书走 `SecretaryControls`/`runSecretary`，使用自己的已登记动作。配置的 `SourceTickLoop` 可在工作台生命周期做有次数上限的来源补查；启动无模型输入不等于没有后台活动或本地记录写入。

## 3. Architecture Invariants

| 约束及适用范围 | 实现、反例与后果 |
| --- | --- |
| 结果对应准确输入；旧结果不自动成为新候选证据 | `snapshot.ts`、`queue-evidence.ts`、`codex-results.ts`、`message-store.ts` 核原件与身份。改变候选或捕获字节应产生不适用/错误，而非本轮成功。见 `tests/w1/collection.test.ts`、`tests/w4/codex-results.test.ts`。 |
| 查看权限与执行授权分开 | `workbench.ts` 的临时查看标识只保护本机入口；`authority-source.ts`、`authority-store.ts` 核本人来源、范围和委托。`AuthorityProfile`可显式登记共享账号模式，只条件化账号相等拒绝；旧profile/来源原件不改。共享保证由原profile投影到Owner/成果视图，不作为动作许可。复制报告或 owner JSON 不能产生授权。见 `tests/authority/authority.test.ts`及Owner/成果页面回归。 |
| 已发送或原进程未知时先查原执行，不自动重发 | `project-chat.ts`、`managed-merge.ts` 查原捕获、PID 与响应；缺失进程证明保留 `unknown`。失去回执、换页面或升级 CLI 不等于从未发送。见 `tests/w7/project-chat.test.ts`、`tests/merge/managed.test.ts`。 |
| 新动作重核阶段条件；新安排不追溯改变旧输入 | `coordination.ts`、`task-store.ts`、`scope-controls.ts` 和具体控制入口执行检查。生产者材料或停止条件不满足时暂停依赖动作。见 `tests/coordination/feedback.test.ts`、`tests/w7/scope-controls.test.ts`。 |
| 完全独立的旧只读结果保持原出处 | `coordination.ts` 在新选择前调用 `CoordinationRecords.independentHistory`，仅为两侧均无共享、登记产物和依赖的未变任务走原消息的 recoverOnly。实际程序、角色提示、源与完整捕获/资源仍核对；不写当前反馈或授予执行权。公开语义见 `docs/task_coordination.md`。 |
| 模型偏好不增加权限，已固定运行不追溯换绑 | `ai-settings.ts` 的项目偏好经执行边界保存；`ai-execution.ts` 和适配器核支持能力。错误模型/强度或不支持组合应拒绝，不静默换程序。见 `tests/w7/ai-settings.test.ts`、`tests/w7/ai-workflow.test.ts`。 |

这些是有范围的实现与已有政策约束，不是对恶意宿主或全部未来 CLI 的保证。提示中的职责规则仍需执行层限制；`prompts/tool_policy.json` 自身标为设计约定，不能证明全部工具已经安装。

## 4. Module Responsibility Boundaries

| 模块组 | 责任和依赖边界 |
| --- | --- |
| 材料采集与对照 | `collector`、`git`、`transport`、`snapshot`、`handoff`、`verification` 保存事实与样本；不把命令成功解释为用户接受。 |
| 原队列及领域记录 | `queue-store` 与 `task-*`、`review-record-*`、`integration-*`、`delivery-*` 维护原任务状态和来源；页面派生视图，不另建批准账本。 |
| 授权、资源与执行 | `authority-*`、`resource-*`、`receiver`、`repair`、`publisher`、`managed-merge` 核原候选、本人来源、资源与真实结果；模型文字不能替代这些条件。 |
| 原生模型与消息 | `native-rpc`、`live-codex`、`live-claude`、`message-runtime`、`message-claude`、`additional-cli` 负责协议、完整输出和失败捕获；`role-prompts` 装配提示而不授予权限。 |
| 项目入口与工作台 | `github-projects`、`workbench`、各 `*-controls`、`project-chat`、`ai-settings` 组织资料和已登记动作；页面不是任意文件/SQL/shell 接口。 |

依赖方向以代码为准：UI → 工作台/具体控制 → 原记录及受管执行器 → 外部程序。记录模块存在跨域校验和 SQL 触发器，上表不表示完全独立服务。

## 5. Data Flow and Data Contracts

“候选”指准备检查的准确代码版本。`contract.ts`、`snapshot.ts`、`queue-evidence.ts` 保存仓库、PR、源提交 H、目标基线 B 等；验证层进一步记录实际树与 HEAD。测试结果与接收判断须对应相同材料，不能只按 PR 编号关联。

工作台计划使用 `schemaVersion: 1` 和 `kind` 区分本机/受控模式，`parseWorkbenchPlan` 核来源、路径、摘要和所选控制。任务、消息、授权、集成和成果各有 `*-contract.ts` 解析器，不能用一个领域的版本号解释全部对象。

请求解析和核权后，原输入/输出保存为文件或数据库原件，派生报告用摘要引用。`task-contact-choice.ts` 只接受绑定计划摘要的预登记联系人：A 的完整回复及资源已处理后才选择 B，B 的完整回复再交回 A；普通报告或畸形选择不会触发任意联系。完整原文、材料消费确认、进程结束和资源状态分别核验。 `implementation-owner-feedback` 从原 Issue 实施结果核当前提交、完整捕获和原责任身份；`TaskInbox` 的原 B 事件保存等待、绑定与撤回，新的 A 只读请求及 B 后续仍进入原消息执行器。工作台只给联系入口识别同项目的动态实施收件人，原实施完成回调接续已收件的准确联系；冷读不发。H0/no_change 的消息资源阶段由原实施消费者明确准入，原结果和保护触发器保留，coordinate 与 implement/test 分别核权及结算。

`capability_contract.json` 是文档承诺登记；当前代码没有从它生成 CLI、HTTP 路由、模型工具或运行授权。

## 6. State and Persistence Model

- `Snapshot.create/resume` 管理清单、原始页与锁。显式输出须是仓库外、绝对规范路径和新私人目录；恢复沿原范围与原件，不覆盖另一个采集包。
- 队列根目录保存 `queue.sqlite`，采用 SQLite WAL（将未归并事务写入旁边日志）、完整同步和事务检查。`QueueStore.observe` 使用只读连接；写入口及格式升级独立，活动/未知操作会限制升级。不能只复制主数据库就宣称得到一致备份。
- 项目秘书保存 `conversations.sqlite`、每次问题的原输入、原生捕获和答案；内存 `active` 只表示当前进程持有的执行。重开查原记录和进程，内存丢失不表示任务结束。
- AI 设置保存在 `settings.sqlite`，按账号、仓库数值 ID 及 node ID 隔离，保留选择版本和变更。保存偏好不是新任务调度。
- 工作台各队列分别读取并保留观察时间；没有跨库同时快照，展示历史发布记录也不表示重新查询了远端。

没有调查到通用自动备份、任意版本自动迁移或系统级断电恢复承诺；安装演练只证明其具体场景。恢复入口见 [SOP](SOP.md)。

## 7. Error and Failure Model

`cli.ts` 对采集/验证使用退出码 0（该请求完成）、2（已保存缺口或观测样本失败）、1（输入/本地错误）；专用 CLI 按其正式说明解释，不能推广统一成功语义。

工作台对未知来源、越界项目、无查看标识或缺配置给明确错误；来源不可用不伪造空成功。部分响应为 503 并带稳定错误名，不表示可以自动重试写动作。报告按文本展示，内容中的指令不变成控制调用。

`managedMergeAction` 的普通重入返回原操作；失去响应用 `reconcile` 查原发送和真实目标，仅确证拒绝后才允许专门的显式重试。撤销权限不抹去已发副作用。项目秘书超时/停止保存原问题与不完整状态；原件被改会显示不可用，不能继续作为追问依据。

## 8. External Dependencies, Authentication, and Configuration

Node 最低 24.0.0，启动还核 `node:sqlite` 严格表、写入和事务回滚；TypeScript/Node 类型、Acorn、smol-toml 最低范围以 `package.json` 为准。`.npmrc` 禁安装脚本及锁文件生成，`tsconfig.json` 定义 ES2023、NodeNext、strict 和 `noUncheckedIndexedAccess`。

Git/gh 使用已有本机身份；GitHub 项目入口只读查询实际账号可访问仓库，不内置登录或账号切换服务。Codex/Claude 和额外 CLI 由操作按实际协议能力核验；Kimi/Gemini/OpenCode 目前接无工具材料消息，不等于受控修复、正式审核或秘书工具都可用。适配矩阵由 [local_ai_roles](docs/local_ai_roles.md)维护。

隔离验证使用 Linux/bubblewrap 或显式选择的本地 Docker socket、已有镜像及配置，不关闭隔离来绕过依赖缺失。本人来源、资源与发布配置均由各自入口验证。[runtime_compatibility](docs/runtime_compatibility.md)规定最低要求和能力检查替代长期版本/路径白名单；一次执行的原始身份仍保留。

## 9. Artifacts and Side Effects

Git 跟踪源码、测试、角色提示、页面资产、规范和历史设计/验收材料。`dist/`、`node_modules/`、锁文件及测试失败目录由 `.gitignore` 排除；编译生成 JS 不等于运行验证。`prototypes/` 的设计原型不是实际 `web/workbench/` 页面。

采集有网络读取和私人文件写入；验证会建临时 Git 现场/隔离进程；秘书显式提问可产生模型费用；授权执行可能写受限工作区或远端 GitHub。刷新报告、保存设置和实际执行各有不同副作用。数据库和模型原件属于私人运行材料，不放入公开 PR。

## 10. Extension Points and Architecture Debt

扩展面是具体协议适配器、角色能力声明、带验证的计划解析与可选控制；添加适配器仍需补实际消费路径和恢复证据，不能只加检测名称就宣称角色可执行。

`queue-store.ts` 集成多领域状态与触发器，修改时容易漏掉预开连接、旧格式和原件消费者；`workbench.ts` 装配多个入口，须查配置关闭和跨项目边界。这里记录维护风险，不预设拆服务任务。通用新开发派发及未完成产品范围沿 [PRODUCT_GUIDE](docs/PRODUCT_GUIDE.md#unfinished-work)的原记录入口跟进，不另建进度账本。

项目秘书明确工作模式从原用户消息固定 `workTarget`，仅该次原生请求及宿主 gate 注册空参数协调工具。`ProjectChat` 的消息关联保存意图，`IssueImplementationControls` 复用原准备/开始与真实报告；完整 `origin` 随新实施请求进入原输入清单，旧输入不回填。原队列最后登记事务核当前采用与准确已有责任，取消意图在此复核；并发新聊天不能多建同一工作。原消息/TaskInbox 与成果/权限/资源事实没有迁到聊天表。

## Change propagation

| 变更类型 | 需要继续调查的影响面 | 相应验证 |
| --- | --- | --- |
| 条件交付的相关材料与安排 | conditional-entry 的固定配置和派生动作 → 原 Coordination / Messages / Queue / Integration / CandidateValidation / MemberSource / Authority / Resources。当前材料单独关联原物理组合，原生输入固定当前关联与相关安排摘要；旧输入按历史关联读取。报告按自身固定输入核生产阶段必需版本，完整后续消费可沿原 output events 追加有界新报告，下游实际消费另记；未发选择仅按原刷新与资源规则更新。后续 RETURN 以准确来源恢复或派生，合法 after.H 续接沿原受管捕获/唯一后继/责任事务门生成实际工作区，成员链按准确 repair 贯通生产者和消费者，旧原件独立可读 | `tests/coordination/conditional-refresh.test.ts`、`receiver-currentness.test.ts`、`early-consumption.test.ts`、`early-receiver.test.ts`，`tests/integration/conditional-entry.test.ts`、`conditional-report-revisions.test.ts`、`conditional-member-repair.test.ts`、`conditional-individual-repair.test.ts`、`candidate-validation-authority.test.ts`，以及原成员重组/权限/资源消费者 |
| 原生完成/报告格式 | `codex-results`、消息消费、秘书历史与页面全文；退出/ack 不能替代完整结果 | `tests/w4/codex-results.test.ts`、`tests/w6/messages.test.ts`、`tests/w7/project-chat.test.ts` |
| 角色选择/程序能力 | `ai-settings`、消息/修复 worker 的固定输入、适配器和旧运行读回 | `tests/w7/ai-workflow.test.ts`、`tests/w7/additional-cli.test.ts`、`tests/w7/ai-settings.test.ts` |
| 队列格式/授权/停止条件 | 预开连接、任务阶段、接收/合并、页面控制和原资源占用 | `tests/authority/authority.test.ts`、`tests/merge/managed.test.ts`、`tests/w7/scope-controls.test.ts` |
| 受管发布配置与保护读取 | `merge-store`按新profile的sharedAccountPublisher核Owner／执行／发布账号重合及固定配置，仅新状态派生共享保证；`merge-provider`和preflight核account_publisher／旧isolated_publisher／fixture的当前能力配对，旧捕获不添字段。`merge-request`生成固定端点，merge-provider保留原公开导出与捕获。现有gh程序在内部固定每命令令牌、实际账号／repo scope／仓库admin与push，向固定GitHub API请求。可选凭据类别；`merge-preflight`以准确classic404及同次管理读取证明无classic，oauth_repo_admin另核本次准确repository的admin／push，原 managed-merge/queue记录与授权资源、结果回读继续消费原核查。merge-contract允许空资源数组，merge-store在prepare／dispatch共用的current中核无账本条件并复用原Owner资源矩阵；历史及已发查回沿原记录。部署类别声明不自证身份，classic缺项证明在旧配置/classic200路径零新增管理读取，未支持语义继续拒绝 | `tests/merge/contract.test.ts`、`tests/merge/policy.test.ts`、`tests/merge/managed.test.ts`及`github-cli-publisher.test.ts`；本地HTTP/Owner与资源样例，非生产身份证明 |
| 指定审核方规则 | `merge-provider` 按实际新审核要求生成固定只读GraphQL查询，`merge-preflight` 核原规则结构、准确候选与直接目标及服务端现行可合并状态。原普通审批、检查、Owner/资源、managed-merge发送登记和回读恢复继续，旧无新要求路径零新增query | `tests/merge/designated-reviewers.test.ts`、`contract.test.ts`、`policy.test.ts`及`managed.test.ts`；真实子进程/HTTP及明确规则样例，真实组织规则生效另核 |
| 原实施结果到秘书补充 | project-chat 保存原请求和接续登记；issue-implementation-controls 复用原工作和授权。正式修复换提交时，formal-review-controls 核实发布、当前双审及原执行证据，补充审批按该证明保存独立版本。普通实施请求保留真实的普通前序和正式修复来源。撤销后 currentAdoption/currentScope 为空，latestAdoption 只保留历史及新目标链接；共享或独立队列都在最后发送前复核现行采用 | `tests/project-repair/integration.test.ts`、`tests/w7/project-chat.test.ts`、`tests/w7/project-chat-ui.test.ts`、`tests/w7/formal-workbench.test.ts` |
| B 问题到原实施负责人再回 B | `implementation-owner-feedback` 核原完整结果/当前提交，TaskInbox 原事件与 TaskHistoryProjection 保存准确身份和单份全文；TaskControls/工作台精确唤醒已收件联系。`runMessages` 在原捕获恢复之后，从原 run→TaskInbox 请求识别 ownerContact，A及回B的新执行必须取得现有签发、匹配原目标的当前来源 proof；普通消息不新增此要求。宿主复用原 Issue reader，无 reader 的通用消费者明确拒绝新投入/输入；MessageResources 在实际领取前复核，发送前再读当前 Issue并保留本地同步门。已发捕获/资源清理不受新输入检查阻断；no_change 不造新提交 | `tests/project-repair/integration.test.ts` 原负责人联系组合、原秘书补充回归，`tests/w6/task-intake.test.ts`、`tests/w6/task-contact-choice.test.ts`、`tests/w6/message-resources.test.ts`、`tests/w7/github-projects-ui.test.ts` |
| 零输入消息的资源取消 | 原 `MessageResourceRecords` 统一判断取消阶段是否还有未清投资：精确从未领取的申请无供应方结算义务，held仍结原claim；此判定供消息包装层、旧阶段再准入与TaskInbox投影/未发关闭使用，不改变全局settledOutcome或执行held门。取消和原claim最后登记共享队列事务，普通coordinate也不能从已关闭阶段回落取得新claim；申请与原件保留 | `tests/w6/message-resources.test.ts` 的原资源竞争/已发/未知场景，`tests/project-repair/integration.test.ts` before-claim正常HTTP及before-send回归 |
| 秘书明确工作到原实施者 | project-chat-contract/repair-native 逐请求双层工具限制，ProjectChat 原意图/取消与 IssueImplementationControls 原输入/最后登记/直接控制；旧问答和补充保持 | `tests/project-repair/integration.test.ts` 秘书工作场景，`tests/w7/project-chat.test.ts`、`tests/w7/project-chat-ui.test.ts` |
| 工作台来源/项目选择 | GitHub 账号缓存、任务筛选、秘书来源、已配置控制与完整报告；普通评论从 `project-chat-contract` 经 `workbench` 固定项目分发到 `github-projects`，反向分页游标按账号／仓库／条目隔离，体积延后和正文缺项进入原哈希观察；`reception-controls` 仅桥接明确动作到原 sourceTick/Authority/Resource/receiver，不新增队列或自动派发 | `tests/w7/github-projects.test.ts`、`tests/w7/project-workbench.test.ts`、`tests/w7/project-chat.test.ts`、`tests/events/normal-entry.test.ts` |
| Node/启动/提示资产 | 构建输出、启动清单、校验前加载、历史原件、已结束组合接续 | `tests/w7/workbench-launch.test.ts`、`tests/w4/role-prompts.test.ts`、`tests/integration/node-continuation.test.ts` |

按实际影响选择调查和验证，不要求每次变更重跑整张表。


初次 Issue 实施沿 `workbench → issue-implementation-controls → 原 TaskRecords / IssueImplementations / authority / resources → issue-implementation`。固定工作区准备、`RepairTools` 的限定写入/预期树与共享宿主提交原语、注册 Docker 测试和原生捕获复用；执行角色是新的 implementer，不调用 finding/repair 循环。测试工具复用 `projectModelTestResult`，核执行健康后只传控制器事实，原日志不进入模型。取消及后续准入区分未来资源定义与实际登记：仅确证未派发的取消终态可无原申请，已有领取/未知/损坏仍沿原资源记录处理。状态与原件留在原队列 operations/events/blobs，没有新队列或批准账本。修改这些共享边界时，除原 repair / resources / authority 外，还核 `tests/project-repair/integration.test.ts` 的正常入口组合和 `tests/w7/github-projects-ui.test.ts` 的项目切换；真实原生验证边界见 [实施说明](docs/issue_implementation.md)。

确证未发的登记沿原固定请求补 bind；已有操作的纯输入准备在原 controller lock 内核原派发、输入、H0 文件/暂存和写者后继续首次发送。`IssueImplementations.unsent` 复用原权限/资源/取消/停止事务检查。普通首次实施、接替首发和验证修正先持久化派发，再在原队列写事务内复核授权与停止并同步传输。正式修复接回 H2 同时复核正式审核和普通实施。同库共用最终写事务，分库固定先正式队列、再普通队列。普通派发意图在传输前提交。原生/工具/修改或未知占用不进入纯输入准备分支。


### 正式 PR 外层流程的影响传播

原生 `turn/start` 共用 `BoundedCodexSession` 的发送回调。保留准备阶段的撤销检查。调用方保存发送意图、完成派发登记和适用的同步准入后，`LiveProcess` 写入通信前同步复核准确操作目录的 `revoked.json`。已落盘的撤销拒绝该次发送，保留原生意图及调用方已提交的记录。普通实施、未发送接替、验证修正和正式审查沿各自原事务消费此检查，验证修正仍同步核原失败文件和工作区。独立本机 `runRepair` 的 Claude 影响阶段在最后一次异步刷新后同步复核同一操作，随后才可创建影响进程并提交输入。文件撤销独立于 SQLite。

正式审核在 `QueueFormalRoundHost.submit` 的事务回调中，于阶段登记与同步准入之后复核原操作的 `revoked.json`。检查成功才执行 Claude 启动并写入或双审 ACP 派发，也才允许兼容 Kimi 从登记回调返回到发送逻辑。ACP 提示边界随获准的实际发送写入。撤销使本次派发事务回滚，保留原阶段、捕获和目标占用；双审关闭原会话，保留关闭通信，重复启动或冷读不会重发被拒输入。原生传输仍在实际写入前再次复核。

`formal-review-controls` 是正常任务页的可信目录消费者，沿原 QueueStore operation/events/blobs 装配 `formal-review-material`、`formal-review` 和 `formal-review-host`。完整不可变 PR 材料及按需调用方读取与可写文件范围分开。正式双审和组合审查的大材料固定完整 Git 差异与文件的摘要清单。两个原会话分别接收完整差异分段，已交付的差异页同时满足该席对同一偏移的请求。每席的源码请求和偏移保留至交付完毕或明确撤回。冷读组合审查按保存的分页版本核对实际输入。缺少完整请求交付证明的旧通过记录保留为历史，用户可为同一受测组合显式发起新审查。旧单席仅接收完整行内材料，缺少分段覆盖证明的历史记录只读保留；新完整审核/整批独立验证使用原 native/Claude 捕获；正式影响角色按冻结选择可由 `formal-kimi` 复用 `ExtraCliSession` 执行，核实际 profile、准确单次输入边界、完整 ACP 和进程退出后登记原阶段。最后异步 host 刷新后同步核档案/会话，再由原 effect 登记并立即写输入，不增加原队列或资源记录之外的执行通道；综合及授权修复保持原事实会话。正式双审在派发前按实际输入编码及现存原件核留存空间，并核已知交换输入与结束记录。返回后用两种协议实际落盘的通信和记录核对单文件、阶段总量及双席结束上限。超限时保留原始捕获。原操作核对所有实际发送、有效返回及已启动席位的退出后，以文件字节数和摘要登记待补证。首条输入被额度拒绝时，以登记记录、实际通信和无发送意图证明零输入。结清和账本发送前复用同一原件校验。原件缺失或变化时保留待核，冷开也不重发。全批反证后的合法本人问题沿同一双席捕获校验进入本人决策。单轮原日志快照不替代进程退出证据。

工作台向原正式控制器传入绑定已核项目身份的 AI 设置读取回调；新请求封存时读取当前 AISettings 快照，一次捕获三个角色，定时接续与手工准备使用同一来源。回调不缓存启动时选择，也不改写已有请求；保存选择不可用沿原等待记录处理。调整此装配时核 `tests/w7/formal-workbench.test.ts` 的真实定时器、手工核对、设置变化/默认/不可用和跨项目场景。

`reception-controls` 对正常新接收使用同一项目设置回调，仅固定专用 receiver 角色；旧 receiver 以及已保存而未发送的原计划先复用原绑定，不读取新偏好。`receiver` 保留 Claude 默认/旧捕获，并可沿同一生命周期使用 Kimi。`formal-kimi` 仅以两个固定角色身份共享无工具 ACP 检查，formal 旧请求/完成格式不变；Kimi receiver 完成件另保留准确全文供原无效结果纠正和发布回流。`LiveProcess.request` 的可选同步 effect 将 Kimi 实际问题写入包在原 receiver 事务中；原调用未传 effect 时保持原行为。`receiver-metadata` 只从注册计划/捕获 blobs 投影真实程序、模型与会话，供队列页面和 ReviewRecords 共用，不探测当前安装。传播验证见 `tests/w3/receiver-kimi.test.ts`、原 receiver/治理/纠正、判断记录、AI设置/正常入口及 formal Kimi 测试。

由 `composition-cli import` 导入的有序多 PR 验证沿固定 `receiver-cli run` 或已配置的工作台接收。需要正式审核时，每个成员使用自己的当前材料、采用范围和两家公司原报告。接收绑定顺序、所有受测前缀、最终提交和树、依赖记录及原报告。受审树与各段受测树相同且最终保留成员改动时，逐段比较原验证定义、实际执行环境和已登记观察。不同受测树先从原 Git 缓存按 NUL 分隔的路径、旧新 blob 与文件模式核对改动原样应用、互不覆盖。再按已采纳范围和成员正式材料中的同一登记计划与 Docker 环境，核组合每段的结构化行为变化是否已有适用的成员原证据。覆盖不足、新效果及同 PR 历史成员适用性未明时转组自身审核。最后发送按队列路径的固定次序锁定消费者和全部来源，再核原件、Git 证明和授权。接收者对准确组合返回独立判断，旧原件保持可查。传播验证见 `tests/merge/formal-admission.test.ts` 与原 `tests/composition/reception.test.ts`。

组自身审核由 `composition-review` 在同一个队列操作记录准确组候选、范围、全部成员与真实 W2 原件，沿 `project-issue-review` 的原本地组合双席、交换和捕获查回运行。合成提交使用本地 Git 身份，真实 PR 逐个读取其原来源。已关联普通工作的成员沿准确 PR 查原任务，读取采用要求、登记计划及覆盖该成员的原验证。新组审核与独立接收各核自己的本人授权，已登记账本沿原领取、留存和结算。正式两席和接收都在原正式来源及相关普通工作队列的固定顺序锁内重新核对同一材料。工作台组合任务页显示按已保存来源核对的状态和两席原报告。来源、验证或适用性改变会使旧结论成为历史材料，实际发送之前仍由各自入口重新核对。

正式当前性检查把冻结 Issue/采用范围与要求摘要及原 AuthorityRecords 当前采用绑定，host 刷新后消费实际采用来源，PASS 终结事务再次核对。此检查不依赖已返回阶段的执行权或已结算资源；采用改变时保留旧报告并等待新准入，不修改原输入。正式后继登记和中央 check/effect 事务沿固定 previousOperation 核父祖先停止，公开状态继承同一停止；正常已完成但未停止的父轮不需保留旧运行 claim，已发结果仍可保存。反证正式结论复用原 owner/PASS 判定，修复 needs_owner 也消费既有 owner 出口。

原 AuthorityRecords/ResourceRecords 通过明确 opt-in 的正式消费者分支接入，`formalWorkSha256` 区分固定正式工作与普通接收；旧接收/repair/publication 拒绝挪用该绑定。原 ReviewRecords 共用发布返工事件及反思入口。`formal-candidate` 在发布核回后沿原 collect/verify/readPacket/import 生产新材料，用真实在运行报告绑定测试权限，并经 W2 原容器结束捕获后结算与导入。没有新余额、恢复队列或通用发布器。项目准备保留固定 H/B 的独立历史和共同祖先供后继完整读取，checkout 仍是 H。正式停止在远端项目确认前消费原请求中的项目身份；旧无绑定请求只接受已发现的本地项目映射，不改写旧输入。

正式审核的阶段推进及终态事务都核原资源结算。提供方的申请与结果发送记录保留，回执未知时原操作继续占用目标。已有结果派发只沿原申请查回，确定结算后才能继续。捕获缺口的终结在全部结算返回后再次校验原文件，然后同步写终态和释放占用。

旧正式请求的工作关联沿原项目和实施责任核对，并从原 Issue、受测工作与固定 PR 的 H/B/目标恢复组合。恢复结果追加到正式操作原事件，原请求和摘要保持。正式源码响应及重放、修复文件效果和 Docker 启动沿原阶段事务同步复核组合，工具响应仍核实际回合在途。过期审核的显式结清共用操作锁和原队列事务。事务核对原材料版本、同一 PR 的实际材料变化、已采纳范围替换或登记撤销，并要求执行原件证明未派发。仅 PR 材料变化时，同一队列事务保存原始来源观察、结清原操作并为当前材料协调新的来源包。已登记的首个只读审查阶段还需证明本地握手已正常退出、无模型发送意图、无工具、写入或测试，资源没有发起领取。保存原证明和终态后释放该操作的准确占用代次。普通页按实际队列与目标分支展示阻塞请求和可用动作。

新候选材料通过 `FormalReviewControls.prepare` 共用检查，自动接续与手动新请求均核完整材料或原受管验证终态的准确报告摘要。终态、报告导入和占用释放共用队列事务；旧版已结清但未导入时，仅沿登记包保留原验证字节的来源换代链补录，并复用原资源结果。手动核对及其响应只读所选条目。正式历史查询先按登记条目筛选操作，再读回其完整捕获。旧登记沿原请求识别条目。页面逐项显示证据缺失，自动核对继续访问同队列或其他队列的无关条目。`formal-candidate` 复用 EventRecords 的显式来源读取，登记沿原来源刷新，本人和资源查询结束后，`formal-candidate-source` 为每个实际 Docker 启动意图保留一份固定只读 GraphQL 原响应，核仓库、目标、PR 和 Issue，以及每组评论和审核的覆盖计数。原 Docker 执行门核完整捕获摘要、组合、登记包和采用要求，同步一次性消费绑定后启动。来源轮询、原 REST 观察和结清流程沿各自原件，GitHub 响应内及响应后仍无远端原子保证。手动核清原探测容器未启动且已清理、验证报告无测试阶段时才可接续，原验证已登记时沿用同一操作与授权，按已保存事件补齐缺少的阶段或继续准备已绑定的捕获目录。验证操作登记前，从上级审核的原事件逐次核对恢复关联。开始准备前登记尝试，已尝试但缺失的原件继续待核。过期的验证可从上级审核条目显式结清，沿同一执行锁重核未启动原件和资源。仅 PR 材料变化时，以验证器登记的来源包与新观察为证据。原资源已领取时走原账本登记取消结果并查回，结清重读所保存的来源及未启动证明。仅材料变化时，同一事务完成当前替代包绑定、终态和原占用代次释放。等待期间候选推进时，在事务内核同一 PR 完整的新观察并与原取消观察一并保留。已关闭的新观察只在 H、B 或目标确实变化时允许走该路径。同候选关闭或观察不完整继续待核。核清未启动及原资源后只释放旧验证的占用。原候选仍有效时，显式复核可用新包登记同一提交的新验证，沿用固定 Git 快照，新操作保留原结清引用。`repair-native.readRejectedFormalReview` 只读核验原单轮正式 reviewer 的完整拒绝捕获，`QueueFormalRoundHost.settleRejectedReview` 再核原测试和未变工作区，沿原资源及操作记录结束为待补证。原报告、判断拒绝和进程结束分别保存，正常报告读取与未知执行规则继续沿原入口。传播测试包括 `formal-candidate-live`、`formal-review-rejection`、既有 formal/native、资源和工作台场景。

改变这些共享点时核 authority/resources、普通 receiver/repair、发布批次、工作台项目隔离和启动器完整文件清单；具体测试见 TESTING 的 Issue #72 段。页面脚本和全部 dist/src 模块由原运行清单核对。

### 项目首次准备的直接影响面

普通工作在准备、本人确认和首次实施之间传递同一份 Issue 审查原件。执行器按 `fixture`（协议样例）或 `native_capture`（原生捕获）分别签发和消费审查证明。默认分支前进时，`ProjectWork` 核对固定 H0 在当前目标的祖先链上。整合继续绑定实际 B、target 和受测组合提交。安装版本的启用证明只从同序自身的登记仓库读取，采用决定按所选业务项目保存。

普通工作页、通用任务页及正式准备沿原受测请求读取 `ProjectWorkStore` 与 `TaskCandidateLinks`。有原任务关联时以关联定位 PR，否则核同一要求和提交的唯一匹配。正式入口再核配置、Git 坐标和采用范围，绑定同一个生效要求与登记测试。接收和合并使用同一定位，原普通请求已采用新版时，首次正式轮尚未登记也要等对应正式结论。已核或安装时声明的正式来源身份用于隔离无关来源故障。直接交付解读以生效要求、原请求和登记测试计划定位完整捕获，同一提交的历史请求各自回读。分库时源队列提供证据，动作队列各自核权，两库的采用人、采用来源和范围都须匹配。最后发送沿正式修复交接的锁顺序，先持有正式源队列写事务，再在动作队列事务内复核并同步传输。远端异步读回在取得两库锁之前完成。在正常工作台之外读取普通工作时，合并沿已登记配置打开原工作库，只读核对正式请求指向的原工作和当前验证。安装采用通过相同核对在安装仓身份下读取，后继正式结果继续核发布修复实际使用的测试原件。

新编程接收计划从固定的工作版本或受信的计划模板装配 `integration_acceptance`。接收器保存实际发送的系统提示、材料和绑定。已有适用独立接收沿原判断读回。新版正式修复仅在原会话交接和项目委托共同成立时复用 `RepairTools` 的项目文件操作及完整树提交。普通补充由双审材料决定旧验证的适用性，`no_change` 可在新验证通过并绑定已有提交后继续下一项。

基线变化时，工作正式绑定固定产生等价树的 Git 整合预览，或固定准确合成提交的登记验证。`ProjectWorkStore` 只登记可定位的原组合引用，验证继续从原 Git、Docker 和回执读取。共同补充沿原秘书收件核全部成员的实际采用与验证，再把同一个组合、目标和规则传到两席、技术接收与交付解读。最后同步门重新核签入的测试原件、原工作和收件状态，继续使用各动作原授权。

普通组合动作从已核工作详情固定成果提交、目标分支与基线提交。注册测试在读取本人授权来源后，以同一次 GitHub Issue 和仓库观察复核正文、默认分支与基线，并在同步启动门检查宿主最近观察。首条验证 Git 命令确证未启动时，读回原拒绝并等待显式继续，同一组合目录保留各次拒绝原件。未知执行继续待核。组合审查和交付解读在模型输入前使用同一来源条件。从工作页接入正式 PR 审核时，正式请求同时固定原受测组合，准备和派发时核对其工作、证据、默认分支和基线。组合页按提交、基线和目标分支匹配正式记录。组合证据目录按分支和提交寻址；旧解读先核保存请求的工作和固定 Issue，以及实际执行使用的本地候选身份。同一组合再核模型捕获。普通工作续做继续使用其原固定 H0。交接已发布并通过正式双审的修复时，普通首次派发由原正式队列事务核当前来源包与审核登记包一致，再核采用、停止及普通派发条件。验证沿 `tests/project-repair/integration.test.ts` 的实际 HTTP/Docker 组合场景、正式控制器和普通工作页脚本。

`workbench → project-work → project-work-preparation → BoundedCodexSession` 只读调查固定 Git 材料；`project-work-store` 保存设置／草案／版本及原请求引用。查看钥匙只请求宿主打开短期 `project-work-owner` 窗口，准确确认后由 `project-work-runtime` 发布并读回真实批准，再编译不可变单条目录交原 `issue-implementation-controls → issue-implementation`。后者及原 QueueStore 仍是派发／权限／资源／报告事实来源。完成回调把完整提交接回真实项目独立分支与成果目录，补充复用原责任，历史仍从原消费者读取。采用上游工作流的 V5 准备从材料清单为项目级工作寻找已有的代表性文件，允许仅新增文件的方案留空可改清单。按文件授权仍从可改清单寻找观察材料。项目级 V5 准备和开工以项目工作树的单文件上限核材料，旧准备及按文件授权的消费沿原上限。实施目录从已核准备捕获取得实际工作流。旧准备可沿原文件范围执行，项目级工具需要兼容准备。授权方式不会替旧准备采用新版提示。

每个准备版本固定是否需要需求审核，按项目和 Issue 定位共享原件。新版 V5 和已有明确审核要求的工作在本人确认、授权核回后的目录生成、未发送实施重入及首次输入恢复时核非空计划及同一正文的双公司交换通过记录。生成目录和首次实施请求固定已有两席原件的摘要。普通入口和实施 HTTP 入口共用首次原生发送检查，读取当前工作所绑定的两席原件，并在最后的同步发送检查比较原件摘要。旧的 V5 登记无摘要时，从原工作回读同版证据，保留原登记字节。页面读取同一服务器计划判定。工作台登记待发布关联后打开 GitHub 草案页。用户确认未提交时可结束这次待关联发布，原草案和结束记录保留。较早有草案线索的工作先核回已保存目标和 GitHub 身份，再固定审查输入。用户选择已发布编号时，原项目工作库固定草案、GitHub 条目身份、发布账号、原目标和来源依据。审查目录按完整固定输入寻址，标题的显示变化不改变输入。共用审查的进程由实际发起工作关闭。本人确认修订后先在项目工作库登记待核，再由原发送意图约束 PATCH。最后一次读回与准入完成后立即同步登记可能发送，随后调用原提供方。登记前可明确重试同一意图。停止的工作可明确结清已证实未发的修订。结清与最后派发共用项目 SQLite 写事务。结清核对当前 GitHub Issue 身份，保留原意图和当次读回的正文摘要，仅释放匹配的待核占用。其他维护者修改正文后，另开的工作读取实际新正文。登记后只查回，旧无此阶段区分的意图仍沿原只读恢复。普通入口读回准确正文并核 I0 两席和作者原件，将 I1 与前版及原报告绑定后才交两家公司复核。登记和结清待核在同一事务完成。已有 I0 报告保留，准备和实施继续核它们实际消费的正文。

时效恢复沿 `project-work-current` 封存官方零线程／零输入元数据与当前环境、原准备和准确失败前驱。同步门核固定摘要／期限，原实现消费者核权限、来源和占用；不为旧授权增加覆盖器。已知健康失败由原 issued proof 结为原 `failed/H1=null`，先终态／自身claim，后准确lease释放历史，再由 ProjectWork 先核原版本再一次性保存（revision CAS），推进同工作唯一后继；新request／Grant的0轮仅限这次干净H0初始实施，补充仍沿原正常规则。`work-validation-definition` 从受校验 currentCheck 回读同工作原准备，禁止任意路径或跨工作材料。相关改动回归原 ProjectWork/Owner/implementation/Docker fixture、完整结果／补充读取、旧准备与普通repair拒0；活动预览不得调用新的start。

`implementation-first-send` 沿原实施控制器的显式动作核对旧元数据捕获，或核对已登记派发但完整通信记录证明未发送首条输入的原请求。后者核对原 writer 交接、已结束的原生进程、未变的工作区和索引，再在原操作锁内复核当前批准与准确输入。选定文件模式沿用原基线，项目文件模式沿用原无基线输入。原 store 追加关联事件并沿用原 claim 和资源；报告与负责人证明共同解析该事件绑定的捕获目录。普通项目在首发前因本人来源读取失败时，继续原工作核对原失败事件、实际到达的交接阶段与完整零输入捕获。原生首发及验证修正最后在本人和适用资源读取结束后再读同一 Issue，随后同步核本地撤销、原队列和传输。首发的 Issue 变化及项目身份／Issue 临时读取失败绑定原失败文件摘要并保留读取位置。显式接续按已到的交接阶段核完整原件、结束及零输入，页面资格和发送使用同一冻结验证定义。接替尝试用自身的原件形态证明零输入，与原失败原因无关。原工作台进程仍在时，原执行器在子进程关闭后记录该次接替返回并封存捕获摘要。在原检查点绑定摘要并保留捕获后才释放该次写入锁。验证修正准备在原队列绑定请求、原验证失败、冻结定义和写入锁。登记后的原件读取若在启动前失败，宿主封存该阶段的拒绝原件和实际文件集。接续仍须重核原验证文件、账单证明摘要及当前来源和授权。修正复核原验证失败文件、工作区与旧尝试，再提交发送意图。最后的原队列写事务核对该意图、准确的当前尝试及先前各次尝试的原件。实际发送前在同一事务内同步重读原验证失败文件，并核对 Git HEAD、索引、工作区文件字节和执行位以及原写入锁。当前尝试核登记绑定，已结束证据用于先前尝试。授权和停止检查仍在该事务内。最后复核拒绝时保留已提交的意图，恢复准确原件也不会重开该次发送。成果读回同时核对保留的接替证据。普通读取只派生资格。传播验证见 `tests/project-repair/integration.test.ts`。

项目工作接受同一请求的显式首次输入接续后，按原工作版本清除先前开工的审批待核提示，保留拒绝事件。实施控制器仍负责原请求的零输入证明、当前故障和执行状态。

项目实施由 `repair-workspace` 保存完整 UTF-8 文件内容、字节摘要和执行位，`project-repair` 从同一工作树复制并逐项核对测试候选的 Git blob 和模式。项目工作树每个普通文件上限 512 KiB，最多 2,048 个文件，树记录上限 16 MiB。负责人反馈的同步复核采用同样边界。创建及替换工具产出的文件仍限 256 KiB。保留现场按项目文件上限核对已登记的移动目标，无法核对的目标使报告显示证据待核，其他可核的差异继续展示。

准备模型在用户选择开工范围之前拟定登记测试。采用新版工作流的准备输入同时说明两种环境。项目授权下，Docker 的 `/work` 包含整个受测候选，准备时选取的材料每个最多 512 KiB。按文件授权时，`/work` 只包含选定材料，每个最多 256 KiB。两种环境都将 Git 元数据留在宿主。读回既有准备时，宿主按当时实际发送的输入核验环境说明和容量。

项目级实施者可以先查询拟新增的路径。工作树中没有对应普通文件时，宿主记录本次读取未命中，实施者可在同一回合继续读取调用方或请求创建文件。交付所需的实际源码读取仍须取得文件内容。宿主继续检查项目边界、受保护对象和写入责任。

替换已授权的项目文件时，模型需要提交上次读取的准确摘要。漏填、摘要过期、替换片段不唯一或片段互相重叠时，宿主保存该次请求在写入前被拒绝的回执，返回应更正的参数。实施者在原回合重新读取或调整片段后可继续。读回代码会用原文件和原参数核验这份拒绝；成功改动和登记测试仍按实际回执核对。

项目级实施首条输入会说明当前接收会话已取得该独立工作区的唯一写入责任。宿主在发送前同步核对该会话的交接记录、准确租约和原代码树摘要，原项目授权、受保护路径及停止检查继续生效。旧运行按其冻结的首条输入读回。

对旧版本在第一次文件查询未命中时记录的通道失败，工作页可显式核对并结清。宿主核对项目授权、原进程退出、原工作树与索引、全部读取请求的拒绝回复及首个宿主调用的原件，确认没有写入或测试后，保留失败并释放这次执行的占用。零次剩余修正的工作结清后仍为零次。

同一外部 Issue 下尚未准备的新工作显式请求需求审查时，工作台记录它选用的审查来源。目标、正文和代码起点均相同的工作可引用已有交换；工作目标变化时，两方会看到该工作的原目标与对应 Issue 正文。已有准备继续使用当时固定的输入。

共享变动为 selected_files 的完整 Git 稀疏工作树、Docker材料副本与测试树核验、原实施发送前的基线测试、生成目录的当前版本准入以及工作台启动器资源清单。必须回归原 repair/native/authority/resources、project-repair integration、w7 项目切换／秘书／启动器；新增单元／页面测试见 project-work*.test.ts。无第二套执行器或批准账本。能力和部署边界见[首次工作](docs/project_first_use.md)。

`implementation-validation`只读核单次完整原生报告、注册写回执及健康失败Docker原件，固定已知失败；原store登记唯一验证修正，`issue-implementation`在同operation追加一次上下文／测试／提交。`work-validation-definition`核产品准备与准确材料同意，复用原Authority基线来源，不增动作授权。结果和原负责人证明通过共同捕获读取链核新旧原件。TaskInbox 复核已保存证明时，从原实施记录同步检查原会话目录的准确文件清单和接替归档，包含验证修正后的接替历史。失败终态不进入成功补充／接回。

项目级只读超时沿原实施失败事务与工作后继入口结清。按冻结工具协议、原回执和完整 Git 树核对效果。登记测试仅在原 Docker 捕获完整且已结束、原测试计划和调用与实际受测 H0 树一致时可结清。宿主记录保留读、写和测试次数以及测试通过或未通过的事实，原实施仍是超时且没有模型终稿或 H1。欠缺原件和未知效果保留占用。旧版仅因登记测试存在而拒绝的记录可按新检查重核。结清继续核原项目队列、采用、委托和撤销状态，只释放已核实的原占用。原委托仍有效时，同工作唯一 H0 后继可沿原授权建立，开始前同步核原文件、原测试绑定、索引和已释放的写者占用。委托到期时，结清停在原失败，用户可以在同一工作显式重新准备并取得当前所需的本人授权；尚未登记实施的恢复后继也可在核清原结清和已结束的宿主检查后重新准备。新实施始终需要显式开始和新测试。

已接替的首次输入把当前交接与历史交接分别核对。原尝试和已归档的未发送接替仅可携带各自冻结证明绑定的交接，旧写入锁及释放记录须匹配对应代次和已核实未发送的原因。没有交接的归档保留原状。结清事务前重核包括旧交接在内的原件，拒绝未登记的文件。

超时原件中的 `configWarning` 与线程 `warning` 仅兼容固定的 `multi_agent` 弃用文本及严格通知结构。配置版没有线程或轮次，详情为空，线程版绑定原线程且没有轮次。元数据模型请求、工具效果和模型终稿仍按各自原约束核对。

原通信的尾部可保留一个仅开始的 `final_answer` 项，后续帧只可为绑定原线程、原轮次和该项的文本增量，其他项须完整。完整原通信仍由共享解析器核为未知且没有终态或终稿。宿主只登记未完成项和增量计数，原片段留在封存通信中，无模型报告或 H1。

新selected_files任务的TaskDefinition.paths由宿主从固定H选择小代表材料，仅从原allowedPaths选择不超过64KiB的小文件；已有定义原样。TaskObservation仍只承诺其声明路径和完整HEAD/tree，完整当前性另由RepairTools／implementation-owner-feedback及补充前任的全selected树/index/捕获门承担。V3准备显式给出ESM eval/cwd/no argv ABI与分开的材料预算，V1/V2准确分派保持。


准备输出V4由`project-work-contract`定义专用proposal对象schema；`repair-native`对live与cold按明确preparation profile及准确prompt/input/schema元组双向隔离，旧V1—V3保持各自字符串解析路径。`project-work`只从ScopedStore取得紧邻版本和固定工作目录，`project-work-preparation`核完整原capture与同source／Issue／goal，追加有界未接受报告数据并在发送前同步核原件。固定 Git 文件搜索／分段观察累计最多 768 KiB，按实际发送的完整响应文本计入参数、预算信息和回退。原生协议重发原回复也计入同一预算。超长非法参数留在原始请求捕获中，剩余预算不足以返回回退时记录失败。它不改原版本或提供执行／材料批准；新proposal仍走原所有验证和Owner门。相关测试沿原project-work／implementation-native-profile及first-use HTTP fixture。

首次输入前和写入准备完成回执前，宿主核当前项目身份、Issue 正文与固定主干。每次新材料工具读取固定 Git 对象后，在发送回复前核一次当前项目和停止状态，包含最后一份回复；调用开始仍有本机停止与轮次检查。最后核对失败保留原捕获，冷读只能按已保存证据判断完成状态，不重做当时的项目核对。材料整文件、分段、累计响应与准备时限沿原上限。

`project-work-current`只采集真实当前官方元数据／环境并封存不可变有限currentCheck，所有新批准与最后派发继续走原Authority／billing消费者。失败接续先以CAS固定唯一前后继，原终态、claim释放及准确lease-history完成后才推进原work版本，不覆盖旧Grant或授权。`implementation-readonly-failure`用运行时签发proof核完整唯一原wire／回执、零禁止效果、结束证明及完整H0/index/flags；独立host失败保留无模型报告含义，普通complete／健康验证失败不放宽。原check的raw变化拒绝与新显式观察分开保存，GET不签proof。

`implementation-ai`复用既有AISettings的独立implementer角色，只有新计划冻结项目选择；Native和报告链核实际原模型，不重绑旧计划。`repair-edits`按独立新editProfile合成有界字面替换，仍由RepairTools原完整hash／Grant／handoff／租约／最后同步门写一次；`implementation-edits`从原beforeText核冷回放。新工具spec／首次输入、验证修正、补充和报告按原request/plan/manifest精确分派；旧缺字段走旧字节。受影响回归沿原repair/native/Owner/Implementation/ProjectWork/Docker，无第二套授权或配额平台。
