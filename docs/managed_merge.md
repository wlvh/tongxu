> 当前外部依赖规则：[最低要求与实际能力](runtime_compatibility.md)。旧程序摘要和版本路径只作历史来源；兼容升级按当前能力核查，已发送操作及权限仍按原记录处理。下文历史验证记录不改写。

## 共享发布账号

按Issue #10维护者2026-11-10的明确决定，本人、开发执行和发布可以使用同一GitHub账号。发布账号表示GitHub实际记录的账号，不证明背后操作人分离。另建账号、机器人或GitHub App不再是本轮前置。技术角色的隔离审阅继续沿原流程。

部署者在新的固定`MergeProfile`中登记已给出的模式决定：

```json
{
  "sharedAccountPublisher": {
    "decisionReference": {
      "kind": "recorded_user_decision",
      "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    }
  }
}
```

示例摘要只说明格式，实际使用所保留准确决定的SHA256。该字段严格校验，publisher的`actorId`须与Owner或executor之一重合。省略字段保留旧不同账号检查及原字节／摘要，旧固定profile不静默迁移；已发送操作继续沿原捕获处理。已有Owner与executor同账号的配置仍使用`sharedAccountApproval`核原来源，两项配置分别声明其实际角色。

共享external程序在原能力回执中返回`identity:account_publisher`，旧external为`isolated_publisher`，明确样例仍为`fixture`；错模式、错实际actor、仓库／目标或能力不足均在原preflight阻断发送。原协议不增字段。共享状态追加`publisherAccount`，`configuredActorId`表示配置的预期账号，实际账号证据保存在能力回执并须匹配；`operatorSeparationProven:false`与模式决定引用`registered_not_rechecked`明确说明保证范围。配置与字符串都不能替代实际认证或具体动作的批准。

本次软件适配复用原Owner准确提案来源、权限／资源、停止、唯一写者、服务器规则、发送登记与未知查回。安装者可使用[现有gh登录的受限程序](github_cli_publisher.md)，由该程序在内部取得本次令牌并核实际账号／仓库，原队列按固定协议消费。该程序的安装、真实发送和验收沿Issue10的准确候选记录。当前服务器零票数规则继续有效；CodeOwner／指定审核方强制票数在以后明确选用时按GitHub真实批准规则核准。

以下历史文字中强制账号分离的要求由本节替代。原件与已完成结果仍属于当时配置。

## 指定审核方的有效批准

<!-- capability-anchor: CAPABILITY.designated_reviewer_merge -->
按 Issue #10 本人采用的 CO01—CO06，个人和团队统一称为“指定审核方”。当仓库要求指定文件负责人或团队批准后才能合并，同序保存原适用规则及 GitHub 对当前候选的策略评估，条件满足后继续原合并，缺项时返回具体等待和原始来源。

例如，权限文件需要指定负责人审核，GitHub仍表示分支策略阻断时，本次合并保持等待。批准到位后重新读取准确候选和规则，服务端表示当前可合并，原本人许可、资源、检查和当前H普通审批也全部满足，程序才登记并发送原固定PR/H的合并请求，再核实际结果。

安装者的原受管发布程序需支持新增 `read.kind=review_policy`。它由 `mergeHttpRequest` 生成固定只读 `POST /graphql`，只查询配置仓库、准确PR和目标分支。旧profile格式继续使用，已有无新增审核要求的路径保持原请求序列。实际新增要求出现而程序或读取权限不可用时，状态显示来源缺项。

查询同时核仓库数字id和名称、PR、当前H、真实target，以及直接目标ref的B。`CLEAN/UNSTABLE`是新增审核要求的当前服务端整体可合并证据，原必需检查仍须独立通过。`reviewDecision`作为一致性检查，`APPROVED`和null均须与上述独立证据及全部原门共同成立。`REVIEW_REQUIRED`、`CHANGES_REQUESTED`、未知/矛盾状态、错误或残缺GraphQL响应、错对象和目标变化均继续等待。

零团队门槛和无路径命中可按GitHub当前有效评估正常继续。程序保存每条团队原规则及门槛，当前结果以服务端整体评估为依据。具体成员和逐批准配额由GitHub核算，输出明确标注其来源。原普通审批仍只计当前H、合格仓库权限和非作者，原停止、资源、唯一写者、已发未知查回及准确结果回读继续执行。

个人负责人规则沿目标分支的CODEOWNERS生效，团队必审规则适用组织仓库。软件测试使用明确个人/组织规则样例，真实规则生效需要对应仓库配置、发布程序和权限资源。源码、测试、完整审核、合入安装及真实规则生效分别在原Issue和PR记录。

服务端状态的工程依据来自GitHub GraphQL定义及官方CLI实际消费者，真实组织规则仍按实际条件验证。[GraphQL参考](https://docs.github.com/en/graphql/reference/pulls)、[规则说明](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)、[官方CLI实现](https://github.com/cli/cli/blob/trunk/pkg/cmd/pr/merge/merge.go)。

## 初始实现背景（历史）

继续原 #5/#10 正式受管合入与实际结果核查缺口（G02）。当前前置为 G03 原账本候选 dd5516fb6992b236131901a0924827e15425217f（独立限定修补复验通过，PR33）；新分支 feat/w3-managed-merge，target feat/w3-resource-claims。沿用 PR32 已交付的来源/有限授权与原队列、原资源引用，不新建合并调度或余额。实际 main/PR 合并与治理设置仍不在本轮授权内。

MM01 准备对象必须绑定准确 repo/PR/H/B/真实target、S/r、原接收operation及其独立判断、当前packet/完整subject/T、有限授权intent、原资源认领和唯一目标写责任。技术PASS、材料文件存在或CLI成功均不能替代这些门。过期、不匹配或已有活动/未知写者时不新发。

MM02 发送前读取当前PR head/state/target、直接target ref、适用规则/保护及必要检查来源。PR REST中的历史base.sha与直接目标分支分开，不重复旧base假设；不可得、分页缺失、未知规则语义或权限来源不足保持具体缺项，不以配置true自证通过，不改规则或使用bypass。

MM03 条件发送只针对固定原PR/head，登记原请求在先。最小同步merge协议与异步/stacked/merge-queue明确区分，不能从一个入口悄悄合入额外PR或采用绕过模式。服务端head条件不锁base；报告必须保留这一竞态边界。受管写端不得回退个人gh、credential helper或SSH agent；真实独立写身份不可用时保持该实际动作不可用。

MM04 成功响应之后仍回读原PR合入状态、实际merge commit、parents/tree和准确target；分开未发、拒绝、已发未知、已合入待核、错误目标、准确结果已核。base/树变化时保存原事实，并提供绑定实际版本、真实补验与独立判断的恢复入口；错误target不能用补测试追认。没有自动回滚或未知额度返还。

MM05 失回执或中断先查询同一原操作/原远端对象，不能换plan、目录或ID重发。原作者/执行者已结束且能证明未启动的现场可按既有边界继续；活动或未知现场不抢占。重复入口必须只恢复原请求；明确拒绝的再次尝试仍重核准确授权、候选、资源和规则。

MM06 组合判断不表示可以仅合入其路由锚点PR。单次目标更新必须另有准确集成PR/head/tree与有序成员绑定；缺这种真实绑定时保持待集成。多个PR顺序合入不称原子；A1→B1→A2或最小集成按准确依赖和实际结果推进，不等待整个Issue但也不复制旧PASS。

MM07 用明确本地假服务和真实请求/响应捕获覆盖 head变化、base竞态、错误target、实际树差异、规则/权限不可得、已发未知、重复、晚到回执、补验和原请求恢复。只读真实观察可以复用既有官方入口；本轮不向GitHub发任何合并、Ready、保护设置、提权或部署请求，不创建身份/迁移认证/增加费用，不操作SEC_metrics。实现和独立复核完成后继续G04/G06/G11/G12/G13等前置已满足部分，完整52场景继续保留。

## 当前实现与使用

这是原接收 operation 的后续阶段。先完成原队列的独立接收，配置已有 Owner 来源和受管发布程序；有资源申请时还须配置其原账本。空闲时可从Owner格式12或原资源格式13显式升到格式14，格式15／16及物理17—21的已有功能和保护继续保留。旧客户端不能把正在合并的操作重新影子评估、清空结果或删掉占用；来源、资源和写者不齐时不创建另一个操作代替。

```sh
node dist/src/merge-cli.js configure --store /absolute/private/queue --profile /absolute/private/publisher-profile.json
node dist/src/merge-cli.js prepare --store /absolute/private/queue --plan /absolute/private/merge-plan.json
node dist/src/merge-cli.js run --store /absolute/private/queue --operation ORIGINAL_RECEPTION_UUID
node dist/src/merge-cli.js reconcile --store /absolute/private/queue --operation ORIGINAL_RECEPTION_UUID
```

示例路径和 UUID 均须换成已有的准确现场。`prepare` 先冻结 `{binding,resources}` 并取得原队列唯一目标占用，再登记资源请求。`run` 认领或查询原资源，读取当前权限与规则，重读 Owner 来源，最后登记准确请求再启动固定发布程序。重复 `run` 不重复发已登记请求；`reconcile` 只恢复原捕获和查询原 PR，必要时回报原账本。

`binding` 的完整类型见 `src/merge-contract.ts`：准确 repository/repositoryId/pr/H/B/targetRef/T、原 operation/item/packet、接收 judgmentId/bindingHash、Owner intent、原资源请求摘要、S 的 id/version/bodySha256 与 r 的 id/version。当前单 PR 路线要求 operation 等于 receptionOperation。组合 subject 与集成 reference 不能靠文件填写来获得写入权：当前写端明确拒绝组合锚点；真实集成候选的生成/核实继续由 G05 接入，MM06 不冒称全部完成。

`resources` 是原账本的完整固定 ResourceRequest 数组，摘要顺序须等于 binding.resourceRequests，且覆盖本次原授权的资源引用。生产不新建余额；测试里的 SQLite 余额是明确的假原账本，仅用于竞争与失回执反例。

### 条件性空预算

沿已有消费者的条件，当本队列没有配置任何资源账本，且准确Owner动作的`resourceRefs`、计划的`resources`和`binding.resourceRequests`均为空时，原合并可以继续。程序保存同一空数组计划，经原目标占用、来源、候选、权限、停止和服务器规则检查后发送；空数组对应零资源认领和零结算。该条件只说明本次动作的资源记录，模型调用或其他动作的费用条件仍按各自原授权核准。

准备和每次新发送都核当前条件。有已配置账本却没有资源申请时返回`managed_merge_configured_resource_required`；Owner有资源引用而计划为空时由原资源矩阵拒绝。原明确拒绝之后若新增账本，旧空预算的`retry-refused`也会被拒绝，原完成状态、发送次数和目标释放事实保留。正常非空申请继续逐项核原账本与已持有资源。

历史查看、已发未知的`reconcile`及已知未发的取消沿原操作处理。后续配置账本不会把已经发生的合并或取消改写，重复`run`继续返回原记录；已发未知保持原结果查回路径。

## 发布程序的信任边界

`MergeProfile` 固定已有程序的绝对路径和字节摘要、repositoryId、允许 targetRefs、预期发布者数字 id、executionKind 和超时。发布者 id 须与 Owner 和开发执行者分开。**配置不证明真实身份可用，也不创建它。** 已有受管发布程序及其隔离部署须由部署方核实；当前未装配真实生产发布程序或凭据。

每次以固定 argv `--tongxu-managed-merge-v1` 启动它，stdin 为一个 MergeCommand，stdout 必须是一个绑定输入摘要的 MergeReply。协议回执见`src/merge-provider.ts`，固定HTTP路径与命令生成见`src/merge-request.ts`，旧公开导出继续由merge-provider提供。只有 capabilities、有限 read 和固定 head 的同步 merge；不接受任意 URL、shell、目标改写、bypass 或异步 merge queue。程序仅继承固定 PATH/LANG 和私有临时目录；不继承 HOME、个人 gh、SSH agent 或 API token 环境。配置的受管程序通过自己的已核入口取得身份，缺失就失败，不回退个人身份。

能力回答必须来自实际启动和完整捕获，绑定准确仓库、目标、配置模式对应的实际actor和同步head条件。序列化 JSON 或模型报告无法导入为这次能力证明。这里仍以**固定受管程序及其部署**为信任边界：它必须如实报告并实施自己的身份、权限和无绕过行为，字符串 `isolated_publisher` 本身不构成外部身份认证。测试只安装明确 fixture 程序，真正访问本地 HTTP 假服务，未据此宣称实际 GitHub 身份已核。

规则集独立生效而没有旧版（classic）保护时，部署方可在原格式1配置中登记可选 `credentialKind`，原三类为 `github_app_installation`、`github_app_user`、`fine_grained_pat`，现有用户登录另可采用下述`oauth_repo_admin`组合。这表示部署方已经核实实际凭据类别，并保证同次核查的所有请求使用同一凭据；配置声明不能单独证明身份或权限。传统OAuth/classic用户登录需共同核完整repo范围与实际仓库管理员／写入权限。无此字段的旧配置仍可解析、仍可使用正常 classic200 路径，不静默推断其凭据类别。

## 发送前与发送后的判断

发送前分开核 repository/PR、直接目标引用前后两次读取、branch/protection、适用 active rules、完整有界 check/status/review 分页。required check 绑定提供它的 app；计入当前 H 的审批还读取审核者的仓库权限，不能用旁观者 APPROVED 凑数。REST PR 历史 base 仅保留为 prReportedBase，不替代直接目标引用。原事实发布器也采用同一分离原则，仍只发布评论/status，不获得 merge 端点。

当前有限规则实现支持 PR 审批数量、准确 app/context 检查、禁止删除/强推规则，以及上文的指定审核方服务端策略证据。最后推送者、非零审批下对无法归属修改的额外批准、讨论解决、签名、部署、merge queue、线性历史及其他未知语义会给出具体缺项。GitHub 在请求时的服务端规则执行仍不可省略，实际设置沿原Issue具体授权处理。

保护接口的通用404仍不能当作“没有保护”。只有本次分支 `protected=true`、唯一完整非分页 classic404 对象的 `message` 精确为 `Branch not protected`，并且原部署明确登记上述受支持凭据类别时，才追加同仓库固定 `GET /repos/{owner}/{repo}/actions/permissions`。该接口对上述三类fine-grained凭据要求Administration repository read；本次同一发布程序、同一候选和同一凭据取得唯一完整非分页200对象，且 `enabled` 是布尔值，才能把前一份404解释为没有classic保护。`enabled=false` 也有效，不需要开启 Actions。OAuth/classic采用`oauth_repo_admin`时，适配器每条命令从真实/user响应头精确核repo范围、实际账号和同仓库admin／push；预检另要求本次唯一准确repository200记录也具备admin／push，再共同消费上述精确classic404和administration200。Actions200本身仅证明其接口可读。

这一保守文案白名单不是GitHub永久返回格式承诺，变化或未知继续拒绝。缺失、403、未知404、错误JSON/字段、重复、错候选及分页均不能完成证明；classic200不请求新增端点。证明只消除classic缺项，有效规则完整性、PR/检查/批准、当前H/B/目标、原Owner/资源/停止和无绕过条件仍全部生效；规则读取并非原子快照。固定发布程序及其部署必须真实保持凭据不切换，程序没有因接口响应而取得新的凭据或合并权。受限发布程序尚未装配时该动作仍不可用，现有gh只读调查不能替代受管发送和真实结果证据。

完整 provider 原字节逐份保存为 blob；preflight/readback 索引仅保留摘要、字节数、请求、捕获位置和时间，不把 Buffer 展成逐字节 JSON。原大页不截断、不降低既定页数/单响应上限。实际版本补验材料从准确原引用读取完整 UTF-8 回执，保留来源而不复制数字键表示。

升级前已完成的补验可继续使用它实际收到的准确旧参考材料。仅当原队列仍保有那个旧索引、原回读和全部相符原 blob 时，验证入口接受旧表示的摘要；候选、S/r、实际 B/H/T、独立判断和捕获核查不放宽。表示变化不要求重跑模型，旧原件不重写；不同来源或损坏材料不能借“兼容”替换。

同步 merge 请求仅带固定 H、merge 方法和本操作固定标记。GitHub 的 head 条件不锁 base/target，因此结果必须回读原 PR、实际 merge commit 的两个 parents、tree、合入者和准确目标；目标继续前进时另查祖先关系。原输入、规则读取、授权意图、资源回执、发送过程和实际结果分别保存。进程退出0、接口200、模型判断和代码树核对均是不同事实。

| 状态 | 后续行为 |
|---|---|
| resources_pending | 未发 merge；条件恢复后使用同一计划继续，或确认未发后取消 |
| sent_unknown | 保留原占用，只查询原运行/远端，不换 ID 重发 |
| refused | 原请求明确被拒；显式 retry-refused 重核全部条件，最多三次登记，仍用原资源 |
| merged_pending_verification | 真实版本或证据尚未核全，保持占用，不能复制旧 PASS |
| merged_wrong_target | 记录错误实际出口；补测试不能把它追认成正确目标 |
| exact_merge_result_verified | 实际原 head/base/tree/actor/目标与固定输入相符，读取结果不产生新权限 |
| actual_merge_result_verified | base/tree 竞态后，新的实际版本已取得绑定原回读的新测试与独立判断 |

明确拒绝后不自动再发，也不自动结算成“可退款”。原资源可留待有界重试；显式通过 resource CLI 回报其失败结果后，若原账本已 consumed/released，就不能再用它重试或暗中另认领。最终完成后的结算失败保留原结果待回报，不重跑 merge。

`recover-controller` 检查原控制器/原子进程确已结束。仅原固定输入完整、没有 launch/process/exit 或非空流时，才能记为这次已登记但未启动，沿原操作再试。已启动、活动、未知均不能改成未发。`cancel-unstarted` 还检查原资源状态；取消释放本地目标占用并报告已知事实，是否消费由原账本决定。

基线或树变化时，用 `validation-input` 取得完整原回读材料，交给独立补验。补验须在相同范围和职责安排下独立测试实际基线、候选和结果树，并由另一个接收操作消费该材料。结果树、实际运行环境和各阶段的登记结果均与原验收相符时，原适用结论可继续使用。对照结果也须一致，测试报告中的时间差异可以保留。

其余情况使用 `composition-cli import`，传入单份实际 B/H 的快照、登记的 Docker 验证和 `actualMerge: {path, sha256, objects}`。`path` 保存 `validation-input` 的 JSON 原件，摘要使用去掉 CLI 最后一个换行的字节，`objects` 包含已发生合并的 Git 提交。宿主独立比对提交的父提交、树和 W2 的受测树。对导入返回的对象用 `review-prepare` 取得准确授权，再以 `review` 登记两家公司在原会话交换后的报告。接收读回须消费这份新双审和同一回读材料。`validate --validation-store ... --validation-operation ...` 核完整捕获和当前证据后结清第一次合并。生产补验沿相应运行器的既有授权，仅产生验证证据。

原件导入并登记到工作台后，也可从该实际补验对象选择「准备组合正式审核」。页面从原合并回读和登记测试取得审核对象，以原 PR、实际基线和准确接收动作申请授权。本人确认后，沿同一任务完成组审和独立接收，再用接收操作编号结清原合并。工作台重开沿已登记操作读回。组合审核摘要和原 PR 的权限记录分别由各自的证据核对。

已结清的实际合并可作为采用日常编程工作流的依据。设置入口核对实际安装提交的父提交与受测树，并在写入设置前重新核对原合并授权、补验接收与适用的审核。实际对象发生实质变化时，采用证据须包含实际对象自己的双审。

## 验证与未完成部分

`npm run test:merge` 使用 Owner、账本、发布者和模型协议样例，并执行本机子进程、SQLite、HTTP 和互斥。测试包括两个 CLI 竞争、作用后丢响应、原控制器强杀后的未启动恢复、范围及证据缺项、实际版本补验以及原资源结算。配置 Docker 后，实质变更的补验链也会在本机运行 Git 和隔离测试。历史格式与原件损坏场景继续使用明确的 W2 样例。

GR01—GR04沿同一套件覆盖仅规则集的零批准规则、关闭Actions的有效读取、无类别旧配置/classic200零新请求，以及错误/残缺/重复/错候选的证明仍拒绝；实际本地HTTP合并仍只一次PUT、原回读和失回执零重发。样例中凭据类别明确是测试声明，不证明生产部署；一次调查者个人gh只读200也不进入产品权限证据。

真实独立写身份、Owner 采用/授权、真实原资源接口、治理启用和任何生产合并仍未执行。组合的实际集成写入、完整任务/角色发送与 UI 控制继续按原 Issues 推进。本子范围完成不关闭全部 Issue 或 T01–T52。

接口依据仅用于核对协议：[同步 merge](https://docs.github.com/en/rest/pulls/pulls#merge-a-pull-request)、[保护读取](https://docs.github.com/en/rest/branches/branch-protection#get-branch-protection)、[适用规则](https://docs.github.com/en/rest/repos/rules#get-rules-for-a-branch)、[check runs](https://docs.github.com/en/rest/checks/runs#list-check-runs-for-a-git-reference)。真实支持范围以本模块实现、测试与明确缺项为准。

跨接口读取权限依据：[仓库Actions策略读取](https://docs.github.com/en/rest/actions/permissions#get-github-actions-permissions-for-a-repository)。这里仅使用GET验证读取能力，未开放策略写入。
