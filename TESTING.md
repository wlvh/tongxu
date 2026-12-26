# 测试与证据范围

## 0. Canonical Test Entrypoints

命令来源是根目录 `package.json`；以下均在仓库根执行。先使用 **Node.js >=24.0.0** 且具备 `node:sqlite` 事务能力的环境。依赖安装为 `npm install --ignore-scripts --package-lock=false`；构建为 `npm run build`，编译源码和全部 TS 测试到 `dist/`。不要用旧文档中的锁文件安装方式覆盖 [runtime_compatibility](docs/runtime_compatibility.md) 的明确替代规则。

各 `test:*` 脚本先构建，再由 Node 自带 test runner 执行所列文件。当前没有统一覆盖全仓的 test-all 或 GitHub Actions 工作流，也没有单独配置 lint/formatter 门禁；不要临时新增入口以制造通过。

macOS 测试的临时目录也须是真实规范路径：若当前临时路径经过 `/tmp` 或 `/var` 符号链接，先把 `TMPDIR` 设为该目录的真实路径。例如本机存在 `/private/tmp` 时可用 `export TMPDIR=/private/tmp`，再运行下表命令。否则部分创建私人队列的测试会报 `output_symlink_or_non_directory`；修正测试环境，不修改产品路径校验来放行。

| 现有命令 | 实际范围与前提 |
| --- | --- |
| `npm test` | w1、w2、w3 的 `*.test.js`；包含真实 Linux/bubblewrap 隔离测试，不是全仓测试，不适合作为 macOS 无配置通用命令。 |
| `npm run test:mac` | w1、w3、w4 的 codex-results、w5；不包括真实 W2 隔离、全部 native、w6/w7 或其他领域。 |
| `npm run test:docker -- ABS_CONFIG` | 现有 `docker-suite`：w1 CLI/collection、docker.integration、verification、w3 queue。需已有本地 Docker/socket/镜像/配置；不拉取镜像替代条件。 |
| `npm run test:native` | w4 全部 `*.test.js`，含原生协议、结果、角色、秘书/会话。完整入口还需 Linux/bubblewrap：`native.test.ts` 中五项隔离自检/中断测试在 macOS 会失败；协议使用受控程序样例，不等于真实模型调用。 |
| `npm run test:relay`、`npm run test:repair` | w5 全部；后者只运行 repair 文件。测试中的本地执行和模型协议样例分开解释。 |
| `npm run test:receiver`、`npm run test:publication`、`npm run test:secretary` | 各自单个 receiver、publication、secretary 测试文件，不能代表相应整个目录或所有新消费者。 |
| `npm run test:pair`、`npm run test:messages`、`npm run test:tasks` | 分别是全部 w6、指定 messages/message-claude/message-continuation 文件、task-intake 单文件。 |
| `npm run test:workbench`、`npm run test:deliveries` | 分别是全部 w7、w7 的 delivery-* 子集。二者完整入口均需 `TONGXU_TEST_DOCKER_CONFIG`、可用 Docker 和已有本地镜像：相应成果执行/退回场景使用真实隔离测试。完整 `test:workbench` 还需 `/bin/zsh` 执行 `workbench-launch.test.ts`；这项启动器前提不属于仅运行 delivery-* 的 `test:deliveries`。其他本机 HTTP/协议样例不替代真实隔离或浏览器视觉验收。 |
| `npm run test:authority`、`npm run test:resources`、`npm run test:merge` | 对应 authority/resources/merge 目录；校验本人来源、资源及受管合并的样例，不能证明生产配置已启用。 |
| `npm run test:events`、`npm run test:coordination` | 对应 events/coordination 目录，校验来源、排序、阶段依赖、反馈与恢复。events 的 normal-entry 场景以原接收/来源/本人/资源协议样例走真实本机 HTTP/SQLite/子进程；不等于真实模型或浏览器验收。 |
| `npm run test:composition`、`npm run test:review-records`、`npm run test:project-repair` | 对应 composition/review-records/project-repair 目录，分别检查材料组合、判断原记录和受控修复接收。三者完整套件均需 `TONGXU_TEST_DOCKER_CONFIG`、可用 Docker 和已有本地镜像；composition、project-repair 的测试文件在加载阶段检查配置，review-records 的 queue-repair 测试也导入强制要求配置的准备文件。 |
| `npm run test:sessions` | w4 role-prompts 与 session-* 子集。包含固定候选提示源的缺件、摘要变化、路径越界及不支持协议的反例。w7 的 project-chat 覆盖 AI 设置只读入口，workbench-launch 覆盖候选缺件或损坏时冷启动、现行提示读取、候选失败与恢复，以及运行文件完整性。 |
| `npm run test:integration`、`npm run test:integration-member` | 对应 integration/integration-member 目录；固定 Git 候选、接续、成员修复/重组/反证等。二者完整套件均需 `TONGXU_TEST_DOCKER_CONFIG`、可用 Docker 和已有本地镜像；integration 及成员修复都使用 `tests/integration/fixture.ts` 的共享准备流程，在进入该流程时强制检查配置并执行真实隔离验证，不能只按少数文件判断环境要求。 |
| `npm run test:delivery-validation`、`npm run test:delivery-assessment` | 对应 delivery-validation/delivery-assessment 目录，二者均导入真实 Docker 验证 fixture，需 `TONGXU_TEST_DOCKER_CONFIG`、已有镜像和可用引擎；模型判断另用明确样例，不能把它称为真实模型验收。 |

按变化风险选择已有入口，说明哪些覆盖重叠。本文不把所有命令设成每次文案修改必跑清单。运行环境不同的尝试分别记结果；macOS 套件通过不能覆盖 Linux/Docker 未运行或失败。尤其 `test:native` 名称不表示它全部跨平台；其完整隔离入口见 [w4_native_inspection](docs/w4_native_inspection.md)。

## 1. Testing Philosophy

### 共同成果、登记验证和正式审核

- 新的组合审核保留初审和每一轮补读报告。复核 `tests/merge/formal-admission.test.ts` 中的 `composition exchange retains`，检查另一席的原输入、重开后回读和接收调用次数。P1、关键缺证或需本人决定的问题没有解决时，接收调用应为零。单纯的补读请求由材料读取器处理。若补充了受审提交的源码，两席都要对同一缺证给出核实说明并引用同一份实际补入的原件摘要。保留旧输入，回读时仍须核实未解决的缺证。
- 查看共同成果时，先核本地原件和成员，再说明能否确认它仍适用于当前项目。GitHub 来源暂时不可用、主干或 Issue 有变化、原件无法核实和没有登记分别处理。前两种可以查看已核实的历史结果，不能因此取得当前交付或执行许可。用 `normal shared verification resumes` 检查两个入口和缺件反例。
- 原生实施的登记测试、同会话修正与超时核清见 `tests/project-repair/native-registered.test.ts`。核清保留已完成测试和修改，错误的许可摘要、不同的 API 地址、仍活跃的测试客户端或篡改回执均须被拒绝。协议样例不动用真实账号，登记测试使用真实 Docker。
- `project-work-ui` 模拟列表只含工作摘要，详情才含当前请求的命令。请求编号变更、控制器停止或仅刷新页面都不能答复旧请求。`ai-settings` 在真实 SQLite 写事务中往返 Claude 协议的允许和拒绝。`native-registered` 从同一 Codex 会话已经交回的修正核对写入交接，改成本轮另开会话的记录时阻断。另开修正上下文的原树交接由 `project-repair/integration` 核对。
- 对拒绝一次本地命令的情况，`timeout-declined` 先经真实登记测试，再以受控协议提出带有 `environmentId=local` 的请求，记录拒绝，最后模拟等不到模型终稿。核清时，命令必须有本次明确的拒绝回复，命令开始、拒绝、结束与重开后的原会话记录一致，退出码为空。这个结果仅证明未运行命令。错线程、错请求、重复回复、缺回执、非本地授权或批准后使用拒绝状态等对照在 `tests/w4/codex-results.test.ts`。
- 正式双席审核的 `active formal review source gap` 用真实队列和受控时钟重放 32.287 秒来源空档。已经派发的审查可以保留原会话读完固定材料。任何新命令许可、模型输入、修复或接收仍按实时条件检查。观察到候选变动、停止或撤权时保留旧报告，阻止新动作。
- `formal controller preserves` 覆盖正式 PR 不分页时初审提出、交换未再提及的缺证和本人问题，检查重开结果及原问题显示。分批补证以两席核实和最终复审为准。用 `attached-batched-open-coverage` 和 `attached-batched-verified-coverage` 对照。
- `owner-transport` 模拟委托原件两次连接超时。只允许已发送的只读审核在原核验的有效期内保留进度。旧凭据不能批准新动作，超过原有效期就停止。另核对真实撤销、原件移除及恢复后两席各自只发一次原输入。
- 原生实施若已用 `git mv` 或 `git rm` 改动，核对工作目录、Git 待提交内容和登记测试的文件树。对照直接改名、同会话修正、超时核清及暂存内容冲突。首次派发仍须核实初始文件和暂存内容没有改动。

- `normal shared verification resumes` 同时验证同一收件保留旧失败和已通过记录时的两处展示。通过记录仍须与当前成员、测试和受测树一致，按指定提交仍能独立检查另一次失败。
- `normal dual formal review fix keeps` 分别模拟已结束的 Docker 环境探测、测试客户端编号被占用。修复者的补充收件和复审详情仍读出覆盖提交。实际执行和原件损坏的对照仍须拒绝。
- `first use expired failure same-work zero-round restart` 验证首次测试失败后保留原失败并继续原工作。`tests/project-repair/native-registered.test.ts` 还覆盖原生工具首次失败直接结清、结清凭据被改动和同会话修正后仍失败三种情形。

- 普通 Issue 与追加要求的初审意见也须保留。用 `Issue approval cannot drop` 核对实施前置凭据，用 `legacy supplement approval` 核对早期消息记录。初审提出的本人问题不能由作者代答。普通缺证可随修订送回作者。
- `normal dual formal review native-fix` 核对修复会话直接改动文件、未改码和稍后发布三种交接。核实原会话、文件范围、已释放的写入权及对应测试。已采用的要求若未产生通过验证的提交，仍须明确选择继续，重新核对同一份已批准的要求。协议样例不能替代真实在途交接。
- `a read-only formal reviewer` 检查只读限制下的两席核实结论。即使有写入委托也不向只读会话派发修复。Google 新输入附带 JSON 字符串转义示例，旧输入保持原样。格式错误的终稿只保留原文，不能计作有效报告或允许接收。

- 用 `tests/w7/issue-draft-replay.test.ts` 区分已完成的草案、独立验收计划和仍有活跃写者的任务。用 `a material follow-up preserves` 核对审核者在补读时明确拒绝的原文和前三份报告。核清时不得增加输入，原命令缺终态时保留占用。
- 用 `tests/project-repair/integration.test.ts` 的 `the workbench separately confirms API fees` 检查本人费用确认、项目委托与重开复用。该用例在写入计划后、实施输入前停止。用 `native-registered.test.ts` 的 `default-api`、`changed-account`、`changed-api` 和 `no-fee` 检查默认程序、修正、换账号、换路径和无授权。使用隔离的虚构账号，不访问付费服务。
- `tests/w7/ai-settings.test.ts` 和 `tests/w7/project-work-ui.test.ts` 检查原程序发出的单次命令、原窗口、拒绝、撤回、重复答复和实际发送记录。协议样例不证明某个已安装程序会发出这类请求。
- `native-registered.test.ts` 另核对中文和带空格的 Git 改名、文件改目录、文件执行位、大差异、较长等待配置和超过 16 MiB 的原始输出及修正回读。暂存内容与受测文件冲突时仍须保留两份内容并暂停。受管合并后的独立接收见 `tests/merge/formal-admission.test.ts` 的 `actual managed merge closes once`。

两席初审交回后，下一批材料尚未派发时的外部读取失败，见 `tests/w7/formal-workbench.test.ts` 中 `before the next review page`。原程序活跃时等待新的完整核对。重开已退出的原会话时，核对两份初审和前序材料、原生历史、工作目录、写入占用与当前委托。只发送缺失的输入，分别保留原进程与接续进程的退出回执。任一席历史变化后不能进入交换。若接续后的补读在发送后因宿主关闭而中断，须核实原进程组结束、原线程明确标为中断、没有终稿、每条命令都已结束。只有完全匹配时才能在原线程发送单独的继续要求，留存两次输入、不同回合与原报告。真实运行还应分别核对本次宿主版本和被审候选，以及两席实际输入中的对方意见。

正式审核的输出容量按宿主可用内存设限。工作台用例另核对超过 16 MiB 的输出，以及旧宿主在原会话交换时达到容量上限的情况。即使原线程已保存完整文字，中断的轮次仍不计为正式交稿。两席历史、原始输出、已结束的命令、会话与候选一致时，才允许原审核者在同一会话另行交稿。只保留已登记的初审和补读，交换输入与继续要求分别留存。

`tests/w5/formal-review.test.ts` 使用 48 条意见核对多页报告的整批核实。应逐条覆盖已冻结的编号，缺少、重复或替换任意一项均不通过。每份单独报告的格式及条数限制保持不变。

`tests/w5/formal-review-phases.test.ts` 核新旧输入、四阶段的材料范围与混合缺证。`formal-verification.test.ts` 核独立全量判断、互送全表、无新依据不重复判断、跨页补证与重开、旧版整批或分段三轮重放。原报告缺失或变更时不能据此交接或通过。

`tests/w5/formal-review-native.test.ts` 核新版程序接续既有线程，分别检查线程创建版本与实际启动程序。原线程或身份变化时拒绝。`formal-subscription.test.ts` 另核 Pro 仅原操作使用已有点数，缺少本人确认、允许自动购买、范围变化和发出前撤销均阻止新输入。

`tests/w5/formal-subscription.test.ts` 用本地协议样例核同一委托下的订阅续查、上限过期、原件变化、同一工作区的登录人变化和零派发。样例中的零点数上限只验证程序判断，不能替代真实账号的费用证明。`tests/w7/formal-review-ui.test.ts` 核费用提示。`formal-workbench` 在初审、未发补读、交换和分段核实分别注入两次订阅查询失败，核原阶段、报告及发送次数，再恢复；另核原修复树单独恢复测试时没有模型费用查询。

第二席同一次会话交回多份核实报告后，若下一份附件读取等待许可时中断，`cold-verification-peer-split` 核对原会话、已交回报告、未答的读取请求和取消终态，再继续对应的核实。历史路径不符时不发送。对应的 `peer-fix` 和 `peer-writer` 用例检查后续写入交接和登记测试。首次或连续多次恢复线程被已有写者拒绝时，须保留每次拒绝的原件，逐次证明未发送，再按平台实际核准的写入权继续。没有新输入时，对席无须重复交稿。

修复已启动但来源读取短时失败时，`tests/events/formal-fix-source.test.ts` 核定时查询只在原有效期内重试开头没有响应字节的请求，保留失败原件。`cold-verification-peer-writer-fix-gap-split` 通过工作台恢复原线程、保持原交接和工作目录、核对原命令及修复范围、合并中断前后修改并运行登记测试。反例只改变历史中的命令退出码，工作台必须保留修改且不发新任务。原写入者、测试实际启动者与恢复宿主分别核实。

在 `tests/w7/formal-workbench.test.ts` 中，`cold-verification-split` 让第二批核实时的授权依据过期，恢复后核对第一批输入没有重发，原会话完成剩余判断。`cold-mixed-reopen-split` 和 `cold-mixed-test-recovery-split` 用 52 条意见核对重开交接和继续测试。两种路径都须核对全部 40 加 12 条，只允许一项独立修复，其余 51 项保留，不能发布。

两席意见交换完成后，若原授权来源长期读不到，`cold-verification` 用例会先让执行停下。只有重新确认授权并核对原候选、两席历史、已结束的原命令和明确的中断状态，才向原会话发送一次继续核实的要求。原批次、旧报告和输入保持不变，核实交流后重新打开仍能查到同一结论。把该轮改成已完成的对照必须没有新输入。

当两份初审均已交回，OpenAI 在补读差异时中断，`tests/w7/formal-workbench.test.ts` 的 `native formal material interruption` 用例通过原入口冷启动核清。核对 Google 的已结束会话、两席原报告及请求、所有已交回的补读轮次、原工作区和最后一次中断。若原线程仍在运行、缺少前轮记录或编号不符，保留占用。核清后只登记待补证并释放占用，不派发新输入，不把补读当成已交流。该用例使用模拟的原生协议。实际核对时还应比较前后原输入摘要与正式阶段数量。

- `tests/project-repair/integration.test.ts` 的 `normal shared verification resumes after a proven preview init refusal` 用真实 Docker 检查冷开和工作详情。模拟环境探测与测试客户端的旧编号同时被占用，再分别损坏退出记录。读取已登记结果必须按原回执判断，未登记的执行仍需检查当前进程。同一次对话读取应只核对一次已登记的组合。下一次读取必须能发现损坏。
- `tests/project-repair/native-registered.test.ts` 通过本地 Codex 协议样例调用真实登记测试。分别覆盖普通完成、先通过再失败、原会话修正、修正仍失败、测试后改树和缺少登记证据。检查调用记录、容器原件和最终提交，并确认已覆盖的最终树没有重复生成宿主测试目录。
- `tests/w5/formal-review-wait.test.ts` 检查每轮总时长、同一会话的调查进度和停滞。工作台双席样例还验证已保存的项目限制、命令许可等待及新旧报告。受控测试不证明两家模型在真实审核中都已交回报告。
- W3 旧发布程序的三个升级用例需要 `TONGXU_LEGACY_PUBLICATION_SOURCE` 指向已构建的 `d9e3881`，`TONGXU_OLD_PUBLICATION_SOURCE` 指向已构建的 `6fe2ac8`。用旧程序能读的接收样例生成记录，后两例由旧程序自己产生发送原件。保留旧发布程序被拒绝、原进程存活时禁止结清、结束后只结清一次的断言。仅使用隔离的模拟远端。

`tests/w5/native-resume-history.test.ts` 用真实子进程占住样例中记载的旧进程组编号。读取已结束的实施记录时核对原退出回执、会话和封存摘要，编号被占用仍可读回。另用活跃写者验证续办在启动和派发前被拒绝，原写入权保留。该测试使用协议样例。实际工作台复核时，从原收件打开共同组合成果，刷新后核对两项采用记录、工作详情的提交和文件树，并比较读取前后的派发记录。

条件交付入口沿 `test:coordination`、`test:integration` 和 `test:integration-member` 验证。`conditional-entry.test.ts` 覆盖正常 CLI、完整接收及下游实际消费、来源变化、原 W1/W2 保留和候选共用三批限额。`conditional-member-repair.test.ts` 覆盖原 RETURN 到成员 H1、真实隔离验证和重组、来源过期/失败/候选变化、正文更新后的组合复用与准确接收输入。`conditional-individual-repair.test.ts` 还覆盖准确 after.H 上的新 RETURN、同 H 新材料与任意外部 H 的当前等待、旧未知/损坏捕获/未核资源/工作区占用、原终态能力移除后查回及旧 task-only 记录。成员场景的 `current-parent` 覆盖成员H/manifest不变时父材料更新后的正常CLI修复、准确新父全文绑定、完整历史排除、未知/损坏拒绝、多当前父歧义，以及成员导入后按原修复绑定的精确历史终态查回。独立运输断言覆盖99前缀成员SHA与精确组合PR路径的区分。成员场景的 `second-round` 运行两轮真实修复、各自采集/自身 W2/重组/导入及组合自身接收，并断言新旧原操作和证据不串用。本人来源和账本由明确样例提供，运行报告分别记录实际 Git/Docker 与模型/远端样例范围。

`tests/merge/formal-admission.test.ts` 的有序多 PR 接收场景需 `TONGXU_TEST_DOCKER_CONFIG`。它们沿实际 Git、登记 Docker 组合验证、`composition-cli import` 和固定 `receiver-cli run` 执行。同库与分库正例核实际发送中的四份完整原报告、每段受测提交和树、独立接收的原回执及重开零重发。来源、目标、成员版本、顺序或受审前缀变化，以及最后发送前已提交的停止均有零新输入反例；单成员通过仍不能代替组合。作者、模型和本人授权使用协议样例。

同一入口另核两个从共同基线分别增加参考文本文件的 PR。组合最终树与单成员树不同，实际应用的 Git 模式和 blob 差异逐字节一致。已登记的 Docker 检查实际调用项目 API，观察基线、各成员及组合前缀的功能状态和参考数据。同库和分库正例核四份原报告及行为证据后取得独立组合接收。相同输出的另一份未登记计划、发送事务中拿不到 W2 原 Git 对象均保持零新增输入。当前置程序仅在两份文件同时存在时启用功能，即使 Git 差异原样应用、登记测试退出 0，也须等待组合自身的正式审核。

逐段树相同的组合也从原 W2 报告核定义和实际环境。叠加 PR 用例观察相同树的第一父提交差异如何影响登记结果，并断言有实质变化时接收输入为零。匹配的结构化观察及未声明样例的完整执行继续复用原报告。改变工具定义的用例使用同一镜像和 Git 树，另可通过 `TONGXU_TEST_COMPOSITION_ALTERNATE_IMAGE` 指定已有且兼容的不同本地镜像，验证报告的实际镜像变化也挡住接收。

组合自身审核场景沿 `composition-cli review-prepare`、`review` 和已配置的工作台独立接收 HTTP 入口。核两种实际协议输入均绑定同一无 PR 编号的合成 H／树、完整成员顺序、登记验证和结构化行为，两席的首个输入独立，交换各保留原全文。工作台核原报告、来源补查、无组审时零接收输入以及冷开零重发，并保留旧验证的两席报告。受管账本结算、原件缺失、成员或共同 Issue 变化、换序、换验证和发送事务前停止，分别核正式两席或独立接收的实际输入数。长夹具沿现有 `SourceTickLoop` 续读自己的来源，原观察有效期判据沿用产品规则。

停止与同一受测组合重审继续沿原 CLI 和工作台读回。零输入停止恢复核原通信、退出、账本取消及同目标后继可启动，缺件反例仍保留原占用。完整原结果的登记遭中断时，沿同一操作结算并读回。共同 Issue 更新的用例保留实际 Git 和登记 Docker 验证，核原操作待结清时拒绝重审、新计划需准确授权、两席实际消费新正文、重复调用零新增和旧完整报告可查。

同一组审测试还核完整报告后的显式重审，以及只有首席实际送达并返回的停止。后者从原操作核两席通信、进程结束、Git 与账本，缺证明继续保留占用，核清后保留未完成报告并释放。两种已结清的情形均需为原受测提交另取准确确认。协议夹具分别记录审核与接收的输入数。

有序组合产生新 PR 的用例走实际整合 Git、独立登记 Docker 测试和 `integration-cli observe-candidate`。远端身份和模型是协议夹具。两席冻结新 PR、原组合验证与成员原来源，核工作台登记、CLI 接收的实际输入及受管合并准备。成员讨论、成员采用范围、最终头和原组合验证变化分别挡住新的接收或合并调用。

普通工作采用变化的组审用例从工作台继续原承办，保留不变的 PR、Issue、Git 提交及原组审。补充要求登记后暂停在首发前，核旧组审只供历史读回、接收零发送。原工作对同一提交完成新增登记验证后，核同一受测组合用新授权登记双审，两席输入带新要求及原计划，随后独立接收。

`tests/project-repair/integration.test.ts` 用同一项目的 A、B、C 核秘书冷开。未选 C 的队列读取失败时，正常 GET 仍能列出 A、B、历史和原收件，所选目标继续核自己的身份。同一入口用两种旧共同补充格式留存实际双席协议原件，再用原收件补核实际镜像。对错报告摘要、成员接续已占用和原报告待核的请求保持零新增输入。新决定及成员审查通过后，用真实 Docker 验证原共同脚本，并核旧报告与原收件仍可读。

`tests/w7/ai-settings.test.ts` 和 `tests/w7/ai-settings-ui.test.ts` 核工作流源包暂缺、已固定观察尚未登记结果时的冷开、同一请求取回以及显式另查。首次采用比较里核旧宿主准备指令和实际基础提示。后续比较使用两份按摘要登记的实际源包，检查文件原差异、受影响的装配和当前源包不可读时的待核提示。采用测试继续核准确安装、原合并、跨库写锁及项目身份。上游、本人授权和模型使用协议夹具。

工作流预检还使用摘要正确但缺少 Issue 验收计划指令的候选源包，检查原版本比较仍可读，启用被拒绝。合后补验证据在 `tests/merge/formal-admission.test.ts` 从实际 Git 两父提交的末树、登记 Docker 测试、准确双审和独立接收走到原合并结清。该文件也核同仓无关来源离线时的接收、两席已返和分页回合结束后的原操作结清。正式角色和远端使用明确的本地协议夹具。

`tests/project-repair/integration.test.ts` 从普通秘书 HTTP 入口核忙时保存原话、冷打开关联两个原工作及保留原收件。旧共同收件的环境补审覆盖已结清、仅登记、确证未发和已返回返工的原记录。普通实现、补充和 `tests/w7/formal-workbench.test.ts` 的正式修复分别读取两枚本地镜像，用临时标签验证 Docker 最终实际使用的镜像。配置由 `TONGXU_TEST_DOCKER_CONFIG` 和 `TONGXU_TEST_COMPOSITION_ALTERNATE_IMAGE` 提供，临时标签可回收，原源包和镜像无需改动。

`tests/coordination/receiver-currentness.test.ts` 复用原接收与消息 fixture，覆盖同一上游H的证据失效、登记未消费/已消费、旧式和命名阶段消费预备未发、runtime启动后的最后输入门、初次调查携历史未来产物、已发后的完整回复与原run零新增恢复，以及报告SHA不变时的声明依赖传播。断言实际协议输入数量、原产物与消费出处、历史全文和独立A3。Git、SQLite、CLI及子进程真实执行，验证材料和模型为明确协议样例。

`tests/integration/conditional-report-revisions.test.ts` 复用同一 integration/message fixture，验证正常 CLI 中 R1→R2→R3 的报告自身固定输入、新完整回复与原 output 版本、已消费旧报告的下游有限接续，以及旧准备未发的配额等待。分别核显式允许刷新后首次实际输入收到新报告、未允许刷新时具体等待、正常 ownerFeedback callback 发布新版本、历史全文、重复零新增与原三批接收限制。`receiver-currentness` 还核 `refreshUnsent` 下已发原 run 的源失效恢复、完整回复在源失效时不发布新报告，以及无关变化不替换独立未发选择。模型与外部服务为协议样例，Git/SQLite/CLI/子进程和所需 Docker 隔离真实执行。

行为、契约和失败边界优先于实现形状。固定输入减少外部数据漂移；真实外部调用需明确授权与条件。缺材料、未知、部分输出、拒绝和未运行不是通过。某个文件名带 native、integration 或 live，不足以判断它实际启动了什么，必须看 fixture 和执行器。

`tests/w5/formal-candidate-live.test.ts` 覆盖一分钟轮询间隔内的新候选验证、已有不完整条目、手动新审核、原零执行准备的显式恢复与损坏拒绝。`formal-review-rejection.test.ts` 覆盖完整但相互矛盾的正式审核原件、冷重开、原资源结算，以及输入、候选、工具回执、输出和活动进程异常时保持等待。注册测试场景运行真实 Docker，模型和 GitHub 使用明确协议样例。

## 2. Test Layers and What Each Proves

| 层级 | 本项目例子与证明范围 |
| --- | --- |
| 类型/构建 | TypeScript 编译全部 src/tests；证明可编译，不证明用户路径。 |
| 单元/契约 | `tests/coordination/contract.test.ts` 解析阶段与循环；`tests/w4/codex-results.test.ts` 验完整结果格式。 |
| 组件场景 | w7 启动真实本机 HTTP、SQLite 和子进程，但 GitHub/模型可为明确样例；只证明该组合边界。 |
| 真实隔离 | w2 sandbox 和显式 Docker 套件运行真实隔离进程，核主机文件、网络、环境、超时、输出限制及候选树。 |
| 外部模型/远端操作 | 需真实账号、程序、资源及输入/输出原件；协议样例和历史报告读回都不算本次真实调用。 |
| 用户成果验收 | 对准确版本从正常入口完成用户任务并记录本人结果；通过单个测试、生成报告、PR 合并不能替代。 |

## 3. Capability Contract Alignment

`capability_contract.json` 登记文档承诺，`test_anchor` 指向已有测试文件或场景。它不是测试发现入口，也不生成 CLI/模型工具。Markdown 使用契约 rules 指定的稳定 `capability-anchor` 注释；锚点存在只证明结构对应，不证明业务语义。

**Not configured**：仓库当前没有持续运行的九文档 anchor/alignment checker 或相应 package script。更新时核 JSON 可解析、ID 唯一、注释引用已登记 ID、路径存在；本次人工或临时机械检查不能宣称为已安装自动门禁。显式 `test_anchor: null` 必须同时给出具体 `untested_reason`、`pending_since`；有测试则指向实际文件，不从测试自动生成 statement/status。

## 4. Change Type to Required Evidence

先用 [Change propagation](architecture.md#change-propagation) 找受影响路径，再把风险落为具体输入和预期，传播关系不在本页复制。

| 需核验的声明/风险 | 输入、入口与期望 | 已有证据 |
| --- | --- | --- |
| 固定 PR 原件 | 非法 scope 不调用外部工具；候选变动保留缺口；恢复不覆盖旧页 | `tests/w1/cli.test.ts`、`tests/w1/collection.test.ts`；见 test:mac |
| 完整结果与旧原件 | 截断、错误身份或矛盾回执不能成为成功；旧日志按原格式读取 | `tests/w4/codex-results.test.ts`、`tests/w4/native.test.ts`；见 test:native |
| 项目补充与原实施 | A运行时收件，成功H1/资源后以新上下文消费并回原会话；退出执行目录后，同项目已配队列的准确完成报告只读回原会话；错关联／项目、歧义、缺队列、损坏和未知拒绝；取消/停止不续写，冷重开零输入 | `tests/project-repair/integration.test.ts` 新补充场景（真实Docker、协议模型），`tests/w7/project-chat-ui.test.ts` |
| 项目入口及秘书 | 切账号、错项目、重复请求、超时与损坏原件应明确拒绝/保留未知；历史读取无新输入；原等待上限随初始输入、经过/剩余时间随工具观察核验，未开始不造剩余、非负边界和旧无时间字段捕获冷读；24次工具预算随输入/观察核验并可用尽后作答，第25次继续拒绝且不重发；22条观察选1或8条最终引用完成，空/9条/非法ID/错候选拒绝，实际项目输出格式及角色隔离、旧通用格式冷读与未知格式拒绝 | `tests/w7/github-projects.test.ts`、`tests/w7/project-chat.test.ts`；见 test:workbench |
| 秘书普通评论 | 同仓 Issue／PR 普通评论的作者、时间和原链接，最新创建在前／反向分页、按条目绑定游标、空页／部分错误、整条体积延后及超大正文缺项、账号变化与关闭取消；正常 HTTP→协议模型工具→哈希观察→完整回答及冷读零输入 | 同上两个既有测试文件；真实模型问答及既有真实旧原件纯读分别记录 |
| 同标签刷新恢复阅读位置 | 两个真实页面脚本组合冷加载，非最新对话及完整结果、两次刷新、当前身份/仓库核对、失效对话回退、手动选择优先、损坏/不可用存储；仅GET、不自动翻页、不读失效对话；旧非GitHub入口保持 | `tests/w7/workbench-refresh-position.test.ts`，DOM与网络为明确样例；真实浏览器阅读验证另记 |
| 秘书办理已审定工作 | 实际受限工具调用、完整origin输入、H1/同源报告、新聊天准确责任复用、并发登记、普通模式/参数拒绝、错来源、取消登记竞争/登记后关联保存中断、忙席位、旧取消项不改绑、同名目标/origin不符的读控拒绝、晚取消拒绝后的持续回流及冷重开零输入 | `tests/project-repair/integration.test.ts` 的 secretary work 场景（真实Docker、协议模型），`tests/w7/project-chat-ui.test.ts` |
| 来源变化到正常接收 | 原项目任务页补查零模型；新材料使用新 operation 的权限/资源，重复/来源失效/停止不重发，原报告不改写；同项目拒绝经刷新仍可见，停止后从原按钮零输入查回同操作 | `tests/events/normal-entry.test.ts`、`tests/w3/receiver-authority.test.ts`；页面同项目失败/跨项目迟到回复和停止准入见 `tests/w7/github-projects-ui.test.ts`，两组复用原页面 fixture |
| 可选 Kimi 技术接收 | 正常项目设置到新 packet 固定选择、完整原件/真实程序信息、原队列写入事务、费用适用、完整无效判断纠正、已固定未发计划及403原请求遇到新设置失效仍零重发 | `tests/w3/receiver-kimi.test.ts` 复用原 receiver/治理、normal-entry 和 ACP fixture；真实本地Git/HTTP/SQLite/子进程，模型、Owner和账本为明确协议样例。真实Kimi正常路径另记；共享ACP还回归 `tests/w5/formal-kimi.test.ts` 及原消息/角色设置消费者 |
| 模型偏好进入执行 | 新选择随原 worker 输入固定，旧计划不改绑；不支持程序/模型拒绝 | `tests/w7/ai-workflow.test.ts`、`tests/w7/ai-settings.test.ts`、`tests/w7/additional-cli.test.ts` |
| 有限联系 | 普通报告不发 B，合法选择才 A→B→A；不完整结果不推进 | `tests/w6/task-contact-choice.test.ts`；见 test:pair |
| 联系原实施负责人 | A 实际在途时收 B 问题，完成 H1 或证明未变 H0 后只读回答并由原 B 消费；正常页面自动接续、撤回、自然费用等待后冷读零输入与显式继续；绑定后、领取前/发送前需求变化及已发后原捕获恢复；已排队A/回B经tasks或messages CLI、空/伪造checker在来源变化/未变时均零新增，正常宿主与CLI竞争仍只消费一次；来源/暂存/捕获变化拒绝 | `tests/project-repair/integration.test.ts` 的 original owner feedback 场景（真实 Docker、协议模型），`tests/w6/message-resources.test.ts` 的旧运行/待结资源不受新输入门槛阻断，`tests/w7/github-projects-ui.test.ts` |
| 已登记但从未领取的未发撤回 | before-claim需求变化后正常HTTP撤回、重复/冷开/继续零新增，原申请保留、阶段/待办结束、后续同责任可准备；取消先于claim最后登记时普通coordinate也拒绝领取，旧取消阶段不挡新合法消息；曾派发但证明未启动/失claim回执仍核原事实，held只结原claim | 扩展同一 `tests/project-repair/integration.test.ts` before-claim场景及 `tests/w6/message-resources.test.ts` 原provider/消息fixture，不新增测试平台 |
| 本人决定和原操作 | 复制配置不能授权；过期来源/停止阻新动作；失回执后查原合并而非第二次 PUT | `tests/authority/authority.test.ts`、`tests/merge/managed.test.ts` |
| 合并的条件性空预算 | 无账本且准确Owner／计划／binding均空才准入，Owner格式12及物理17—21保留原升级保护；共享账号一次PUT／零资源认领与结算、失回执查回、停止／撤销／未发取消、未启动恢复、明确拒绝后条件重核，新增账本后重试事务回滚且历史可读；有账本／正引用／无账本非空申请均拒绝 | 复用`tests/merge/contract.test.ts`、`managed.test.ts`及原fixture命名选项，本机HTTP／SQLite／子进程真实，Owner／账本／发布者为明确协议样例 |
| 显式共享账号来源 | 新profile严格引用与同ID、精确来源/提案和原动作门、旧字节及profile不可变、正常Owner提交/共享说明和历史成果限定、未选共享publisher仍拒绝账号重合；新模式核账号配对、旧捕获重放、原一次发送／失回执查回及撤销／停止零PUT | 复用`tests/authority/authority.test.ts`、`tests/w7/owner-controls.test.ts`、`delivery-outcomes.test.ts`、`owner-control-journey.test.ts`及原页面fixture；来源/身份为明确协议样例，不证明生产批准；共享publisher消费者复用merge的contract／policy／managed及fixture |
| 规则集与旧版保护缺项 | 已核凭据类别、准确classic404和本次固定管理读取200共同证明无classic，OAuth用户管理员类别另需同次准确repository的admin／push；Actions关闭有效，旧配置/classic200零新增读取，错误或残缺证明及其他规则仍拒绝 | `tests/merge/contract.test.ts`、`tests/merge/policy.test.ts`、`tests/merge/managed.test.ts`；见 test:merge，仅本地HTTP/身份与资源样例 |
| 现有gh受限发布 | 单命令一次令牌、实际账号／scope／仓库权限、发送前PR／B、PUT前后故障、固定API／分页、源码封装、凭据边界及原共享Owner→资源→一次发送／查回；生产传输在本地HTTP实际计数421及持续421至多一次PUT，后续run／reconcile零补发，请求无固定API日期，流式超限／截断／UTF-8错误／取消有界 | `tests/merge/github-cli-publisher.test.ts`，复用原merge fixture和明确gh凭据样例；真实登录只读和远端写入另记 |
| 指定审核方 | 负责人/多个团队/零门槛规则的服务端CLEAN/UNSTABLE及可空审核状态、准确仓库/PR/H/B/目标、错误/部分/矛盾来源、原普通审批/检查及未知规则、一次PUT与原恢复、旧无新增要求零query | `tests/merge/designated-reviewers.test.ts`及原merge三文件，真实子进程/HTTP，GitHub策略、身份与资源为明确样例；组织实际生效单独验证 |
| 阶段前置 | 精确生产者材料与消费证据齐备才开始依赖阶段；独立调查不被错误阻断 | `tests/coordination/contract.test.ts`、`tests/coordination/feedback.test.ts` |
| 启动与依赖 | 旧 Node/缺 SQLite 能力拒绝；程序升级不成为版本白名单；应用资产变化先于导入拒绝 | `tests/w7/workbench-launch.test.ts`、`tests/w4/external-dependencies.test.ts` |

可稳定复现的 bug 优先保留修复前失败输入，再修实现；无法自动复现时保存失败证据与原因。先复用或扩展现有测试，只有独立覆盖缺口才增加新测试。无 test diff 时说明具体既有覆盖及重跑结果；文档-only 检查不能冒充运行验证。跨模块变化要有实际组合场景，各层分别通过不够。

初次 Issue 实施的受影响组合沿 `tests/project-repair/integration.test.ts` 运行，需上表同一真实 Docker 配置/镜像；包含正常项目 HTTP 入口、原授权/资源、两次合法写入、实际注册测试和宿主 H1，模型为明确程序样例。页面脚本场景在 `tests/w7/github-projects-ui.test.ts`。真实浏览器与正常入口真实 Codex 分开留证，不能以这些组件场景代填。

实施报告的 `candidateH` 固定最初 H0，临时受测提交与宿主 H1 分开。`tests/w5/implementation-native-profile.test.ts` 核单值输出约束、旧捕获兼容，以及错误角色/H0、额外字段和扩大决定范围在发送前拒绝；真实实施/测试/提交和秘书、原负责人组合继续沿 `tests/project-repair/integration.test.ts`，其中大文件场景核对大于 256 KiB 的无关文件可从工具完整读取，在注册测试中保持字节和执行位，并绑定同一 H1。不以该协议组代替真实模型结果。

项目级文件实施沿原组合场景覆盖旧工具定义的原成果和负责人证明冷读、合法根路径重命名、损坏写入回执的拒绝，以及停止或验证失败后保留未提交的删改名现场。`tests/w5/repair-edits.test.ts` 核工具版本与完整声明、路径回放和未暂存目标观察。`tests/w7/github-projects-ui.test.ts` 核 Issue／PR 详情读到新默认分支后，较早列表响应及前一项目的详情都不能回写该观察。

该组合还覆盖两处确证未发等待：席位忙登记后释放、最终来源刷新失败只留下原输入；热重试/冷重开均沿原 ID、任务和材料到 H1，原资源只领取/结算一次。补准备前取消/停止、输入或文件/暂存变化、原生启动证据和竞争写者仍须零派发；已发未知继续只查原现场。页面脚本核 registered 的同 ID 补准备、重复点击和项目切换。扩展原 fixture，不另建恢复测试框架。 同一忙席位场景参数化普通请求/补充请求，核 H1/原责任/补充原文、热/新服务实例补准备和原会话完整回流；同名普通请求碰撞时开始与取消均拒绝、原请求与输入计数不变。正确绑定读回及同 ID 改目标/原文的拒绝沿该场景验证。

同一场景覆盖配置资源但尚未 start 即取消，热/新服务实例的新请求可至 H1，原项保持零资源登记/领取/模型输入；已领取取消沿原结果结算，未知及损坏资源原件仍阻下一项。新消费者的两次写入/H1 场景参数化测试打印未选定文件：原日志保留全文，工具回复与全部模型输入均不含原文；旧 project repair 的同类隐私场景继续回归。

过期准备与已知健康失败恢复复用同一 first-use HTTP/Docker fixture：宿主原方案重核零准备输入、真实元数据方法计数、正常Owner来源、新版干净H0及request/Grant0、成功补充和失败终态；intent／terminal／release／version／check落盘后故障以新服务重入，核同身份且无额外版本／评论／输入。原件／索引／账本等拒绝、直接correction和普通repair0、failed0不能普通prepare重置、活动预览不变成批准均定向覆盖。`tests/w7/project-work.test.ts` 补元数据可用性／时效／原件与活动原进程门，页面动作沿原UI fixture；协议模型、真实Docker与仅官方元数据smoke分别留证，不代填真实模型验收。

## 5. Side Effects and Isolation

构建写 `dist/`；安装写忽略的依赖目录。多数测试在 `mkdtemp` 创建临时 Git、SQLite、计划和模拟程序，用 `t.after` 清理，并可能启动本机监听/子进程；失败时仍须检查测试退出与残留。不要让测试使用正在运行的私人队列或真实成果库。

`project-repair` 集成测试按注册顺序等待各夹具关闭后，才清理本测试托管的根目录。某个关闭回调失败时，后续回调仍运行。测试或关闭失败时保留原目录并复制诊断原件。定向回归用同一测试包装器核对目录在各关闭回调中仍可读写，无需启动 HTTP 或 Docker。

W2 需真实隔离设施；macOS 显式输出路径应使用真实规范路径，不能把 `/tmp` 别名强行放行。Docker 配置须对应现有授权环境，不能把不受隔离的宿主执行称为等价通过。专用样例 provider 可能真实执行本地 HTTP/Git，但不应接真实生产凭据。

每次证据记录 exact command、scope、result、not-run reason、environment、side effects、cleanup。真实模型和远端写操作另外记录当次授权、候选、原输入/输出与读回；不为文档同步隐式启动这类操作。

## 6. Test Suite Overview

`tests/w1`—`tests/w7` 覆盖从采集到工作台的历史工作包；新增领域目录补充授权、资源、事件、协调、集成、审核原记录和成果。每个目录的 fixture 提供测试专用 Git/数据库/程序/来源，不是可部署的默认生产配置。`verification/` 保存历史演练与 HTML probe；其报告里的旧通过只对应原版本和环境，不能当作本次结果。

## 7. Known Gaps and Untested Reasons

- 没有统一全仓 runner、持续文档 alignment 或 CI workflow；已检查 `package.json` 与跟踪文件，不称为不适用。
- Linux/bubblewrap、真实 Docker、浏览器视觉、真实模型与生产治理验证均需各自环境/范围；本机协议套件不能覆盖它们。
- [PRODUCT_GUIDE](docs/PRODUCT_GUIDE.md#unfinished-work)保留未完成产品/外部条件的原记录入口；本页不复制当前欠账状态或从测试数量宣布全部验收。
- 最低依赖约束不保证未来任意版本都已经测过。若测试当前升级组合，记录实际 Node、依赖和平台；不用单次版本当永久白名单。

## 8. Lessons Learned

测试曾专门固化以下反例：彼此文件不冲突仍可在组合后失败（`tests/w2/verification.test.ts`）；初始化/控制回执并非最终报告（w4/w6 原生与消息测试）；损坏捕获和原进程未知不能用重发恢复（w7 project-chat）；启动器静态导入可先于完整性检查执行代码（w7 workbench-launch）。维护这些最小反例及其用户路径，避免仅增加更多成功样例而丢掉边界。


## 正式 PR 外层流程（Issue #72）

本地撤销回归复用仓库 `repair-cli revoke`，等独立进程成功退出再继续实际发送。普通首发、确证未发送后的接替和验证修正在 SQLite 派发登记提交后注入撤销，核零 `turn/start`、零新增协议输入、保留已提交意图和同一队列占用与写入锁，重复入口不重发或补造终态。修正另核原失败字节及旧拒绝原件，接替另核原证明文件。正式单席用例在真实阶段事务登记后注入，核零输入和原占用。独立本机修复用例分别在原生传输入口和 Claude 最后一次异步刷新注入。Claude 路径须保留此前原生输入，且没有影响进程启动或 stdin。聚焦用例沿 `tests/project-repair/integration.test.ts`、`tests/w5/formal-round.test.ts` 与 `tests/w5/repair.test.ts`，分别保留 Docker 协议样例和本机受限验证的证据范围。

正式影响阶段另在真实事务登记派发后，由独立进程撤销单席 Claude、兼容 Kimi 和双审 Moonshot。用例分别在 `formal-round.test.ts`、`formal-kimi.test.ts` 与 `formal-workbench.test.ts`，核 Claude 未启动且无 stdin，ACP 保留原握手字节、只追加正常关闭帧、无新 `session/prompt` 或提示边界。拒绝保留原请求、阶段、捕获和目标占用。热重试、冷读和冷重试均无新输入、影响结果或审核终态。

`formal-kimi.test.ts` 复用实际项目设置/正式控制器及已有 ACP fixture，检查能力检测零模型输入、角色保存与请求冻结、完整同批原文回同一 fact、旧请求不改绑、原资源领取与结算，以及最后异步边界的来源/配置/停止/资源变化。错误会话/模型、工具、部分回复、缺 finding 和损坏捕获不能完成或冷重发；首次实际 profile 延迟仅有界等待。该文件的整轮正例仍需要下述 Docker 配置。样例 CLI 均明确为样例；真实 Kimi 影响消费者捕获、整轮其他真实角色和本人接受分别记录，不把 ACP 样例或外部工程审定当作真实软件调用。

构建后可单独运行 `node --test dist/tests/w5/formal-*.test.js dist/tests/w7/formal-workbench.test.js`。包含同会话写入、发布后新候选自动验证的场景需要已有 `TONGXU_TEST_DOCKER_CONFIG` 和可用 Docker；模型是明确的协议样例。验证内容包括完整 PR/额外调用方、直接 PASS 与仅 P2 的零额外输入、空 finding 缺证据、整批双验证、三轮分歧、未变候选反证回流、同 fact session/thread 修复、实际 Git/测试树、准确发布记录、祖先/分叉 B 下的自动新候选采集及已有材料完整再审、项目查询失效时本地停止、离线冷重开与错误账号/项目/入口拒绝、旧无绑定原请求的明确退化和零新增输入、停止与冷读不重发、在途 H/B/target 变化及原容器结束证据。新候选材料沿原 collect/verify/readPacket/import，不伪造 W2。

`formal-workbench` 核两份交换报告遗漏或降低原 P1 时仍需整批核实，两原会话逐项反证后才可结为通过。旧通过事件从原件重新判断。`formal-admission` 核同库无关条目缺失时准确接收仍可启动预检，可能相关或同 PR 的缺项继续等待。`managed` 核新验证原件流损坏、接收过期和锁前变化。`ai-settings` 用本机 Git 和 Docker 核同树补验与安装采用，分别损坏原验证的两个输出原件，并验证登记基线结论变化时留在待验。远端、模型及外部发布身份使用协议夹具。

`project-repair/integration` 核项目首次登记验证先固定已审 Issue、代码起点和测试定义，Owner 确认前零实施输入。缺少适用登记依据的库内脚本及指向其他提交的测试链接无法通过此次准入。`project-work` 核成果解读启动前的原失败回执、显式接续的唯一输入及缺回执时的继续等待。

Issue #123 的普通入口回归覆盖以下连接。

- `formal-workbench` 用独立初审及分段报告复用同一编号的两个不同问题。只有两席核完全部原问题才通过。旧错误结清冷开待证，显式新审后保留原历史。
- `project-repair/integration` 核 Issue 修订写入后宿主失去回执，精确读回原作者输入、未决项和 I1，再由两席复核。错正文和缺原件时等待。第二项工作的不同目标和审核目录由 `formal-workbench` 单独核对。首项登记测试覆盖主干空提交快进仍沿已审 H0、新要求缺适用审查时拒绝。已结束只读超时后的后继复用原项目队列和委托，覆盖过期、另一工作的委托和撤销。
- `formal-admission` 核同库无关组合报告损坏时，普通接收预检与登记的正式来源仍可读取，所选损坏报告继续阻断。实质合并变化用真实 Git、Docker 和本机 HTTP 走工作台的准备、授权、组审、接收及原合并结清，并核错摘要、仓库数字身份和重开后的原操作。
- `project-work` 核解读进程启动后用量读取失败并结束，完整捕获中没有模型输入或发送意图时可显式接续。缺退出原件、存在发送意图或已有输入的情况保持待核。

`formal-workbench` 留存额度回归沿原控制器和真实 Git、SQLite、两种本地协议进程。短回执继续覆盖顺利结清与发送前超限。两席分别覆盖多帧回执在额度内正常登记，以及完整回执超额后保留原发记录与字节摘要，在同一操作结为待补证。两席首条输入被额度拒绝时核实零派发和原资源结算。缺口登记后、结算前中断的测试覆盖原件完整、缺失和等长改写，核对冷开读回、结算及零新增输入。

等长改写用例先让第一次资源能力查询超时并留下晚到的完整回执。冷开同一操作后，检查原阶段和原申请只领取一次，再进入捕获缺口及原件改写检查。读取原生文件前先核等待原因及阶段登记，失败时保留原队列和提供方通信。

普通项目页脚本覆盖组合审查的轮询、停止和切换。旧详情仍在途时切换工作，核对旧响应被丢弃且同项目补读新详情一次。更换项目后旧请求不得再补读。作者修订从运行读到完整正文，仅在点击本人确认时提交原 Issue 与修订摘要。普通需求和组合双审按公司显示原文、结构化发现、证据缺口和本人问题。秘书补充报告回归覆盖两席分别提问、同时提问及无问题，核对查看无派发。项目开发组合回归把实际 HTTP 的工作列表和详情接入页面脚本，通过干净组合的按钮执行登记的 Docker 测试，核对成果提交、目标分支和基线。同一 B 的默认分支改名在最后的 Docker 启动前复核中触发拒绝，检查探测容器的未启动记录、无测试和无成果回执。同样在组合审查及解读准入中核零模型输入。正式双审回归覆盖双方分别或同时提交返工发现和本人问题，交换后沿原双席结束证据进入本人决定，零额外核实或修复。证据缺口和全批反证的分流继续覆盖。

共享边界按改动选 authority/resources、w3 receiver、w5、review-records/counters、w7 正常页面与启动器回归。原生协议样例不能称真实 Codex/Claude 演练，HTTP 测试不能称浏览器验收；独立审核、合入、启用和本人接受另记。配置与边界见 [formal_pr_review](docs/formal_pr_review.md)。

从普通组合接入正式 PR 的用例核准备后和两席之间的目标变化，保持旧 PR 指向与基线相同，检查实际模型协议输入数。组合页面用两种原报告结构核目标匹配和弹窗的发现、证据及缺口。原 HTTP/Docker 组合增加首条验证 Git 命令拒绝后的冷读和显式继续，以及同提交另一目标的旧解读请求保留。局部真实 Git 用例核拒绝缺失、损坏或存在可能启动效果时保持待核，以及并发继续只到达一次测试授权。

正式工作关联回归核旧格式的冷开、原请求摘要、原组合可继续、身份不明、默认目标在两席之间变化及直接成果。过期审核结清用真实 Git/SQLite 验证同分支新基线可以准备、原件可读、重复结清不触碰新占用，可能发送和不明原件保留占用；普通 HTTP 和页面覆盖原操作入口。原生协议回归在 Git 读取时切换已观察目标，核通信记录没有成功的旧源码响应，并检查旧响应的重放、正式修复文件和 Docker 启动的最后同步检查。启动失败反例使用明确 Docker 协议进程验证无 `start`，实际 Docker 的成功路径由原修复组合场景覆盖。

发布后候选验证使用 Docker 协议夹具，在最后一次异步来源核对处改变默认基线，核对不登记过期验证、零 `start`、最后启动拒绝后不留下派发事件。冷开后从完整未启动原件显式接续同一验证阶段，自动继续及损坏原件保持待核。正式结清另核只换来源包、只换已采纳范围、首个阶段已握手结束但零模型输入，覆盖冷开、重复结清和同分支新准入。活跃进程、发送意图、改动原件、修复目录或保留的资源占用会拒绝结清。实际页面脚本与两个 SQLite 队列核同队列跨条目显示阻塞、独立队列分别准入。 同一 Docker 协议夹具还核对过期验证的显式结清、原资源取消结算、原件损坏拒绝和同分支替代准入。授权保留失败后无阶段，以及恢复关联落盘后尚未开始准备，均模拟冷开并验证只登记一次。登记前的回归连续挡住两次启动，冷开核完整恢复链，分别验证关联已保存、已登记准备但缺原件、早期原件损坏。仅更新 PR 说明和回到早先说明两种情况核验证器自己的材料摘要、零原启动、原资源结算、同一提交的新验证及重复核对去重；页面核显式接续动作。普通审核继续覆盖说明更新、来源包换代、零阶段和握手已结束时的采用撤销。 新回归在定时轮询前只读取更新后的 PR 说明，检查已登记验证器零 Docker 启动。终态写入与导入之间注入中断，核冷开保留原占用、原验证只执行一次，以及旧版已写终态在来源包换代后按终态报告摘要补齐。结清在已结算资源后核缺失的原来源捕获和随后失败的来源轮询，绑定完成前仍保留原占用。Docker 协议回归分别在本人读取和资源查回期间只改 PR 正文或只改关联 Issue 正文，核运行时探测和实际登记测试的受影响容器零启动。另在最后一轮来源核对交错读回时，分别只改 PR 正文或绑定的 Issue 正文，各核运行时探测与探测后登记测试的受影响容器零启动。来源协议夹具串行保存并发读与编辑的本地状态。结清在已结算资源后遇到不完整新观察仍保留占用，随后读到同一 PR 的新候选时，核原观察、后续观察、原资源结算与占用释放。也覆盖完整读回已关闭且已换候选的 PR，以及同候选关闭继续待核。控制器和 HTTP 核手动核对及响应限定于所选条目。相同队列和独立队列内损坏 A 的原件，核 A 的错误可读且 C 继续。

项目需求审核与正常页面覆盖“用户视角验收计划”和“用户视角验收计划与关闭条件”两种标题、缺计划拒绝，以及空标题后另有正文的反例。普通 HTTP 新版准备测试核未关联的既有 Issue 缺计划、未取得同版双审时均不会打开本人授权窗口或发送实施。新版正例先交换同版审核再实施。旧准备的实施版本保持独立验证，分别覆盖不同 Issue 的版本切换和同一 Issue 的新工作已审但原件缺失时 V4 可按原范围启动。V5 测试在本人核回期间暂移一方原件，检查目录未创建；普通开工与旧实施 HTTP 入口均核零发送。另在首次原生握手后暂移原件，核原记录无 `turn/start`，恢复原件后通过显式接续只发送一次。首次输入恢复夹具的故障保留包括本人读取子进程的请求、退出码、信号、stderr 和相关队列事件。设置 `TONGXU_TEST_ISSUE_123_SNAPSHOT` 为本次 Issue JSON 快照路径时，同一回归额外核准确正文摘要及原正文的准入。

正式审核夹具失败时原地保留队列、模型通信、资源提供方的 SQLite 与通信、来源和 Docker 协议原件。设置 `TONGXU_TEST_FAILURE_DIRECTORY` 时，正式审核夹具在该处记录保留的队列、原生进程和资源路径。候选验证未越过首次启动检查时，原父操作记录原报告、目录、可用的验证操作编号及刷新拒绝原因。资源夹具另模拟已经记账但未回执的超时，核原操作仍等待、认领保留、冷开零重复输入和零重复记账。捕获缺口场景在提供方已结算、回执尚未返回时移走退出记录，核保留原结算、原占用及无终态；恢复同一原件后原操作只结清一次。轮询虚拟时钟只控制被测审核控制器，原生进程和 Docker 的超时使用真实时钟。

正式修复冷开回归让原宿主在 H2 或健康失败的原件落盘后、队列登记前退出。普通工作冷开回归在成功或失败的验证修正释放写锁后丢失队列回执，再停止工作。两者均从原 HTTP 入口核缺件保留占用、原件恢复后结清、重复调用以及零新增模型和测试。使用实际 Git、SQLite 与配置的本地 Docker，模型、授权及资源提供方为协议夹具。旧版普通验证用同一详情请求跨越原控制器结束边界，核返回的执行状态、报告和失败资格一致。

`possible-send` 遇到首次只读能力查询超时时，先核完整的能力查询原件、未领取状态、零领取尝试、无原生阶段目录及零模型输入，再重开并继续同一操作。强制超时变体必经该路径，两种场景最终都核保留占用、零实际发送及无结算。`formal-candidate-live` 对发布准备的首次能力查询做同样检查。强制超时后沿原操作完成一次准确 reviewer 输入。探测及注册测试启动前，在一次有界 GraphQL 请求处分别注入 PR 或 Issue 编辑并检查零受影响的 Docker 启动；完整覆盖计数、原响应和每次独立启动意图也分别核验。

V5 首次发送的本地控制器用例还核原进程已正常退出、捕获完整及零 `turn/start`。恢复审批后，项目工作显式接续同一请求。原开工拒绝留在历史记录，当前状态跟踪接续控制器，直到同一个请求完成一次原生输入并接回成果。HTTP 用例另核两条开工路由和显式接续。最后一次用量查询后，在首发刷新查询原资源期间只改 Issue 正文，核已结束的原生进程、零 `turn/start`、原领取次数不变；恢复准确正文后显式接续同一请求并核一次发送及原账本结算。

`formal-workbench` 的新候选场景从正常项目 HTTP 入口保存 AI 选择，启动原生产10秒定时器并与手工核对对照；检查新轮三个角色使用当时项目设置，覆盖控制器启动后保存、准备前变更、合法默认、不可用等待及其他项目设置不串用。reviewer/fact 的模型与强度核实际原生请求；impact 核新轮冻结选择，旧影响协议样例没有 live 模型目录，不称已验证所选 Claude 模型执行。旧轮请求保持原字节，查看完整报告不新增模型输入。

`formal-workbench` 的 `fix-late-approved` 场景走原工作台路由、Git、SQLite 和双席协议样例。正式修复不改代码时，检查点后的批准可显式交回原实施。用例模拟普通实施边界，检查准确候选、进程原件缺失拒绝、重复点击及原快照保留。

同组 `fix` 场景从重开的项目对话核同项目另一张已知 PR 失联，原正式修复仍在检查点承接。原来源也失联时，原话保留、零普通接续和零新模型输入，C 的普通接续入口仍可达。来源恢复后检查原修复会话、采用和覆盖提交。用例用真实 Git、SQLite 和 Docker，来源故障与 C 的普通执行边界由夹具控制。

`fix-late-published` 用真实 Git 生成修复提交，通过远端读取和双席协议样例建立本地发布及复审记录，再从项目对话显式接续。Docker 协议样例运行夹具的 Node 验证命令并保留原捕获，普通实施边界使用样例。用例检查旧审批不足以接续、候选退回、写者释放或测试及原生证据缺失、快照保留和重复操作只登记一次。H2 交接另参数化目标替换与撤销无替代：共享／独立队列均在最后发送前拒绝已失效采用，保留原接收者与报告。同提交 PR 说明更新在最后刷新期间换掉来源包时，共享和独立队列的原生通信都核零实施输入，原补充保留；Owner 页面回归同时核撤销后的空现行授权、历史链接和新目标请求。草稿在被撤销的目标仍生效时打开并编辑。刷新后保留草稿，但禁用保存，直到用户主动重新载入。

同一 formal-round 场景还覆盖真实 AuthorityRecords 在途采用变化：直接 PASS、P2-only、全批反证后新正式 reviewer 三个出口均保留旧报告并等待，重复/冷读不多发；未采用提案及采用不变仍正常结束，发送前采用变化为零输入。formal-review-store 用真实冻结采用材料核新请求，并在已结束阶段/原资源结算后改变采用记录，验证较早的有效检查不能代替最终 PASS 事务的当前性复核；普通 receiver 共存与新候选采集/导入仍沿原场景回归。

同一发布后完整再审场景还参数化覆盖父轮在接续前、异步材料准备中、子轮已登记未派发及 reviewer 已发时停止；停止后不新增角色，已发报告保留，冷读不重发。原 store 场景沿两代 previousOperation 验证停止祖先在原效果事务阻回调且不登记派发，未停止的已完成父轮仍合法。反证回流参数化 PASS、合法 owner 和真实覆盖缺口；同会话修复的 needs_owner/no_change 分别保留业务决定/待补证，页面脚本核原问题与原 Issue 交接提示。

正式审核的自动接续沿 `tests/w5/formal-candidate-live.test.ts` 和 `tests/w7/formal-review-ui.test.ts` 核虚拟时钟下空闲360次后新工作、每操作360次上限/手动推进、checking期间重复start、drain不重新设时、停止与单一后继、耗尽提示及等待刷新。该控制器组合复用原真实Git/Docker和明确协议模型，实际模型调用另记。

工作流修订的定向入口包括 `project-repair/preparation-current.test`（分支前进、同树的无关历史及两种范围的空保护清单）、`project-repair/validation-coverage.test`（仍适用的断言、已替代的断言、同一提交的新验证及原件冷读）、`w7/formal-workbench.test`（双审、同会话文件修复、授权与停止）、`w7/ai-settings.test`（安装仓和业务仓）和 `w3/receiver.test`（新旧提示和重复进入）。这些覆盖中使用的协议程序执行真实的子进程与 Git 操作。Docker 协议样例只证明宿主如何处理测试输入和结果，真实引擎与真实两公司调用分别留证。

## Issue114 首次使用直接验证

`tests/w7/project-work.test.ts` 核设置／草案冷重开、项目隔离、固定Git读取、脏工作目录不覆盖、完整成果分支及接回恢复、本机确认短期能力不泄露和单次消费；`project-work-ui.test.ts` 核三个入口、重复点击、项目切换迟到响应及失败提示。原 `tests/project-repair/integration.test.ts` 的 selected material / first use normal HTTP 场景使用真实 Docker、Git、SQLite 与显式协议模型，完成两条未登记工作及一次原责任补充、Owner窗口批准、完整树与冷读零新增输入。它们不是正常浏览器或真实模型验收；Issue114 AC1—AC5 必须在合并主干正常入口另行记录。

首项登记 TypeScript 场景还需将 `TONGXU_TEST_REGISTERED_NODE_MODULES` 指向与登记 Docker 平台匹配、已含 TypeScript 和 Node 类型的实际依赖目录。用 `TONGXU_TEST_REGISTERED_DOCKER_CONFIG` 可给新工作指定与默认验证不同的本地镜像。用例覆盖无计划和缺依赖时等待、冷开固定计划、核对及实跑使用同一登记镜像、旧准备仍沿原计划开工、同会话补读与构建、编译后断言先失败后通过，以及最终 Git 树与受测树一致。使用真实 Docker 和协议模型。

普通打开的回归沿上述两套测试：已完成／取消／无改动记录复用、两实际SQLite连接的创建竞争及Issue读取期间出现终态、原请求失回执查回、明确新建例外、项目／Issue边界和失败后继普通prepare拒绝；页面核失败保留createId、成功轮换及明确newWork动作。合成Issue与受控页面网络不代替主干正常入口复验，不发送真实模型输入。

首次工作的同批故障恢复复用 `tests/project-repair/integration.test.ts`：批准评论读取／账号读取／委托读取中的停止、服务关闭、adopt／delegate丢回执后的同版本页面入口和冷开查回，以及原意图查无评论时零重发。`tests/w7/project-work.test.ts` 核自身目录在init／fetch／checkout边界中断后的同成果接回、外部内容／索引／ref／Git配置／未知进程原件拒绝，并核缺条件时新原话与旧固定目标分开；`project-work-ui.test.ts` 核第二Issue不继承旧工作、原批准按钮和待准备原话冷读。秘书工具参数回归沿 `secretary-entry.test.ts` 的原工作台组合和各开关原生元数据声明。模型与远端仍为明确样例，真实主干正常入口验收另记。

首次准备反馈的定向回归沿 `tests/w7/project-work.test.ts` / `project-work-ui.test.ts` 核 V1 完整读回/确认/开始预检、未知或错配提示拒绝、旧失败有界诊断冷读零写入/零输入、损坏/错角色/缺结束证明拒绝、项目测试准确路径边界和显式新版本页面。`tests/project-repair/integration.test.ts` 的 fixed preparation environment / rejected preparation questions 场景使用真实登记 Docker，核无源/结果/依赖挂载、固定能力原件及绑定/损坏/停止/未知拒绝，以及正常 HTTP 冷开问题回流与同工作新版本。模型为合成协议程序；私有实际任务原件只在仓外另核，不提交到测试。

`tests/project-repair/preparation-current.test.ts` 运行实际准备控制器和本地协议程序，核每次新材料工具读取后、回复送出前只核一次当前项目。覆盖输入前 Issue 正文变化、末次工具项目切换、完成前主干变化或停止，以及完整原件冷读不重做动态核对。`tests/project-repair/self-host.test.ts` 从本仓完整 Git 源文件制作临时工作区，核每项原字节和执行位，再走实际 Git 测试候选导出直到 Docker 启动边界。首次使用场景的共享夹具移到单独模块，原集成文件保留场景登记和原次序。上述定向检查不启动真实 Docker 容器或 HTTP 监听。

首次输入补修继续复用原 integration fixture：合成完整 Git 含未选且未检出的不变链接，真实 Docker 基线与实现测试、历史早登记后同 request/op 的唯一显式首次输入、旧全部原件字节保留、原资源不重复及成果/原负责人统一捕获读取。直接/UI 反例核链接改动与 stage/gitlink、metadata 的活跃控制者/子进程、inputs/intent/tool/部分帧/损坏/改动/歧义/停止，刷新和重复零新增；`implementation-native-profile.test.ts` 核同步门的 inputs/intent→派发→turn/start 次序及拒绝派发时零 wire 输入。私有实际工作只做仓外只读核对；旧控制者仍活跃时预期拒绝，真正接续须正常停止旧宿主后在正常页面另行留证。

已知验证失败的定向回归沿原project-repair integration的 `bounded known validation correction` 场景：未来范围中的可读定义、旧S材料同意、原partial树到首次H1、owner proof／补充／正常接回、再次failed／H1空及占用收尾、中断未知不重发、树／索引／保护／捕获／测试／定义／预算／来源／停止拒绝与冷读。模型及Owner为明确协议样例，Git／HTTP／SQLite／Docker实际执行，真实任务另记。原unselected-source日志隐私、first-input旧捕获及单轮正常成功继续回归；project-work-ui核显式按钮，既有V1/V2提示原字节不变。 普通首发另覆盖本人来源读取失败且从未登记派发时，原工作继续复核已结束进程、完整捕获及未变工作区。活跃进程或原件变化拒绝，成功分支核相同请求、一次发送、原失败保留和注册验证绑定的 H1。

普通首发的定向回归还覆盖交接前或最后一次本人来源读取失败、接替时 `account/read` 明确报错且零线程、接替线程再次零输入失败、保留记录后的冷启动、活动接替和可能旧输入拒绝。普通和接替首发都用第二个进程在派发登记与传输之间提交停止，核原意图保留、零 `turn/start` 和重复请求零发送。在最后一次用量查询后向原目录加入发送意图，核发送拒绝。接替完成后新增原会话意图或修改接替归档，核报告、冷开的实际 TaskInbox 观察、当前上下文和新签发证明同时拒绝，原绑定保留。验证修正场景另核冷开后原失败捕获变化时，已签发的负责人证明和新签发均拒绝。项目级 V5 仅新增文件场景从项目页准备，拒绝按文件启动，按项目授权后以登记测试核新文件及 H1。V4 和 V5 的解析、旧目标表单在刷新前撤销后提交的行为分别沿原 native 和 Owner 场景验证。

首发回归另核交接前 Issue 变化、Issue 连接／服务／限流和项目身份限流、旧失败字节变化和接替时再次失败。覆盖 Issue／已登记派发两种原来源分别接替遇到 Owner／启动 RPC 错误，工作台保持运行及原进程结束两种场景均核原请求与资源、零重复发送、损坏和停止拒绝及恢复后一次首发。冻结验证定义用同一证据检查页面资格和执行。验证修正从原失败树开始，在最后一次本人来源读取时改变 Issue，核实际 wire 零 turn/start、锁及结果未变。通过实际修正入口核缺单份或两份拒绝、可能发送意图伴随缺启动和通信、整次尝试缺失和矛盾拒绝均零新输入。恢复准确原件及原正文后沿同一请求只发送一次修正，并核真实未启动的准备失败可接续。在修正发送登记提交后分别移走旧拒绝原件、仅移走原验证失败文件、改变保留工作区的文件字节。各用例核原生通信零 `turn/start`、协议夹具零输入、已登记意图与写入锁保留，恢复准确原件后显式重复仍零输入。另在准备尝试登记后移走账单证明，核启动前结束、零原生目录和零输入；不同字节仍无法启动，恢复准确字节后沿同一请求及操作只发送一次修正。验证修正回归分别使用控制器配合 Docker 协议样例，以及 HTTP 配合真实 Docker。验证修正和 H2 接回也分别在普通派发登记提交后用第二进程提交停止。同库与分库 H2 使用正式发布记录样例，运行实际 SQLite 授权和原生协议进程，检查持久化登记、零输入和重复请求不重发。现有正式采用撤销反例继续独立运行。

普通 Issue 返工场景用实际工作台入口核首次打开前修改正文并删掉草案注释、错编号或草案拒绝、按实际 GitHub 条目关联、已关联正文再编辑后仍受双审约束。检查两席和作者的实际原始输入包含用户原话及草案依据。另一工作停止时原审查可继续，仅改标题沿原完整证据，I0 原件保持。本人确认后的 PATCH 失去响应且宿主未登记 I1 时，冷开新工作先只读查回、绑定 I0 报告，再允许两席对 I1 复核并交换。旧准备拒绝，重新准备后实施。GitHub 和两家模型为本地协议样例，登记验证使用实际 Docker。工作流切换场景读取普通发送原始记录，核旧准备拒绝项目级工具且可沿原文件范围发送，新准备按项目授权发送新版提示和工具协议。页面回归在项目已有授权时分别核 V4 和 V5 的实际启动按钮与请求参数。

V3准备回归核固定ESM eval/cwd/no-args调用和预算输入绑定；旧完整不兼容require/argv方案仍可读但确认／开始前拒绝。大editable场景以真实Git/Docker使改后总量超过384KiB，保留全部Grant/material写范围，同时小TaskObservation、owner proof、补充／接回可用；改变未被代表观察的获准路径仍由完整树当前性门拒绝。


V4准备沿`tests/w5/implementation-native-profile.test.ts`核手写raw JSON正则／反斜杠golden、非法outer JSON、V1—V3完整legacy tuple fixture、live/cold profile双向隔离和交叉元组；通用生产新准备不接受legacy schema。`tests/w7/project-work.test.ts`核旧完整坏inner JSON仍拒绝、原报告／hash只读连续性、源／目标变化和UTF-8的64KiB／512KiB精确边界。原integration新增正常HTTP显式同工作重新准备场景，以真实Docker环境事实、合法旧V3完整捕获、坏内层JSON到V4新proposal，核旧原件不变、零批准／零实施、最近版本不被跳过；固定大文件搜索和UTF-8分段场景还核缺失路径恢复、800,000 字节非法查询的有界响应及后续读取，并在接近 768 KiB 时核对完整响应字节累计、回退及原请求捕获。该 V5 场景把大文件列入材料，拒绝按文件范围开始，再按项目授权启动，实际登记测试读取该文件并核成果提交保留同一 Git blob。本地控制器回归也以登记 Docker 协议样例核大材料和首发接续。模型及 Owner 为协议样例，实际真实准备另记。

过期与已结束只读超时恢复沿原 `project-repair` fixtures：旧准备宿主重核零模型／零thread，固定时限和真实元数据；项目级只读超时核完整 Git 树、原工具声明和回执，覆盖真实创建工具、已观察进程活动／未知、损坏捕获、工作树变化、可能测试效果和独立工作停止。普通 HTTP 夹具核同一有效授权上的唯一 H0 后继及零额外本人批准。委托到期用例在两次确定未发送后完成一次健康但未通过的登记测试，分别模拟结清前到期和结清后、后继实施登记前到期。它们核对原失败保持可见，冷热读取、重复请求均无新增模型输入或重复结清，显式重新准备、开始和新的本人确认后才发送实施并运行新测试。到期时缺少原本人批准来源仍会阻止结清。已知健康失败或专用严格只读失败先结清准确原claim与lease历史；沿有效原授权恢复时，同work唯一干净H0后继request/Grant0。覆盖显式新check保留raw-index拒绝、GET不换签、语义flags／坏wire／noop replace永久拒绝、terminal/release/check崩溃冷续、后继0成功及再次失败、普通prepare/repair0拒绝和成功后原补充。模型与Owner为协议程序；Git、HTTP、SQLite和登记Docker实际执行。

项目级首次输入在原 H0 上运行健康但未通过的登记 Docker 测试后超时，沿 `project-repair` 的实施控制器和普通项目 HTTP 入口核对。缺失、未结束、绑定或捕获不符、进程活动及结清前变更均保留占用且无新输入；旧版仅因存在测试的拒绝可重新核对。结清后原超时、未通过测试、计数及原件可冷读，无 H1 或模型报告。普通入口需当前授权才能从同一 H0 启动唯一后继，后继使用自己的实施和测试。页面脚本覆盖含登记测试的宿主失败状态。

多次未发送的接替沿同一测试核对：首次交接后本人来源拒绝，下一次在创建线程前失败并归档，最后一次实际首次输入经已结束的登记测试后超时。旧交接须有冻结证明的原字节和对应释放的写入锁；无交接的归档不补造。核旧交接缺失、改字节、未登记交接、错误释放原因，以及结清事务前改动或新增交接，均保留原占用且无新输入。

同用例在最终尝试发出已知 `multi_agent` 弃用通知的配置版和线程版。两条原通知可随超时原件保留；未知通知或文本、非空配置详情、错误时间戳、错线程、额外轮次字段或携带结果的通知均拒绝，保留原占用且无新输入。

最终超时用例另保留一条未完成的 `final_answer` 开始通知及同线程、同轮次、同项的文本增量。完成通知冲突、伪造终态或完成回执、后续工具或其他项、错绑的开始或增量，以及更早的未完成项均拒绝，保留占用且无新输入。宿主只说明有不完整输出，片段不进入报告，无完整模型报告或 H1。

`w7/ai-settings` 和 first-use implementer 场景核独立Codex实施角色、中央OwnerIssue合法来源、本项目snapshot→request/plan/manifest→Native实际model-choice、旧无字段默认以及后改偏好不重绑。`w5/repair-edits` 与 first-use literal edits 核UTF-8/BOM、字面唯一匹配及重叠／边界／XOR拒绝、原原子写和最后fence、原p与完整before/after、合成大文件小wire的真实Docker H1／cold／修正／补充。新profile和旧默认精确分派；官方CLI schema接受smoke只建独立thread后close、0turn，不能替代真实产品模型验收。

本轮定向回归由 `formal-review-material` 和 `formal-workbench` 使用 #137 的真实基础与候选 Git 对象，核完整差异、变更大文件、两个原会话线上的分段和组合读回。实际 Git，模型为协议样例。Issue 的正常 HTTP 场景覆盖关闭未提交草案后另开 Issue、旧工作核回原目标、最后读回失败后同一意图只发送一次以及响应丢失后的 I1 冷读。保留移动的单元和 HTTP 场景覆盖项目上限内的大文件、确切差异、重开及原文件变化时的证据待核。

`formal-review-material` 核多个源码请求、页偏移和明确撤回在后续报告变化时仍可重放，也用接近预算上限的 Git 差异核交付前后重复请求只发送一次。`formal-workbench` 核真实大候选的旧入口准入、原零页 PASS 冷读降为待补证、行内旧入口和组合双席逐字节读回。旧组合协议样例只索取一页源码后交换，冷读保留历史结论并允许显式新审查，原件缺失时保持待核。页面测试核实际重新审查请求和两席各自的本人决定问题。正式控制器以真实 Git 和协议样例核三份累计输入跨预算前的拒绝、预算内两席完成、退出回执保存及冷开零重发。全批反证后，普通报告读取控制器的实际结果并核单席、双席本人问题。 `project-work` 和普通 HTTP 的修订场景核最终读回中停止、准确的未发送结清、I0 冷开及同一意图的一次有效 PATCH。其他维护者修改正文后仍可结清，另开工作记录实际正文且没有 PATCH。已有可能发送标记及旧意图继续保留待查回。

`cold-mixed` 系列通过工作台原正式控制器、协议样例和真实 Git/Docker 核对含缺证的本地修复。运行中交接和从已结清的原会话继续均只修双方确认且独立的条目。全依赖缺证时修复输入为零。修复完成后核原线程、测试、写锁释放、读回仍为待补证、拒绝重复交接和拒绝发布。`limited repair` 另核错版本、分歧、缺依据和重复编号。

`cold-mixed-test-recovery` 在实际登记测试的依赖挂载目录就绪时模拟中断。继续前核实原操作者退出、原修复报告和工作树、全部测试输入和 Git 准备退出记录，确认没有运行时请求。测试校验活动控制器、已有运行时或挂载目录出现内容时不再启动。原工作区的唯一写入交接不变，登记验证只运行一次，没有新增模型输入。另由 `readonly project inputs` 核对真实 Docker 中只读依赖、空目录回读及内容与符号链接拒绝。

首席尚未交回初审时，`cold-initial` 在命令开始后模拟授权证明失效。先从原生程序独立读回已结束的命令，恢复原线程前后分别核对同一输入、同一回合、所有命令和终态，才能发送一次接续。第二席首次派发仍在独立初审完整返回后。`cold-initial-active`、`cold-initial-other`、`cold-initial-stopped` 分别保留命令未结束、原输入不同或用户已停的对照，均不得有新输入。

`cold-initial-deadline` 在原首审接续后让补读超时。控制程序重开后要保留两席原报告并完成当前补读和交换。`cold-initial-deadline-changed` 改变原生回合的终态，必须保持未结且不再发送。期限届满本身不能证明原回合已中断。

`cold-peer-page` 用原第二席一次独立的补读请求，在命令尚未答复时中断。只有原进程结束、原生程序确认关闭、会话重读保留原文和报告、同一命令明确失败且没有输出，才向原会话送入一条接续消息。后续交换仍使用全部报告。对照中原命令仍在运行或内容不符，都不得新增输入。这个判断只用于已核清的只读补读，不能证明普通实施命令没有改变文件。
