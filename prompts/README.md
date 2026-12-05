# 同序角色指令 v2.3

角色模板不是已经运行的Agent，不授予工具权力。装配：固定 `runtime_contract.md`＋一个角色文件＋适用的固定上游完整提示＋本轮可信输入。不要把所有角色拼给秘书。角色不要求常驻进程，整体复盘复用审核角色的按需模式，不新增管理层。

| 角色 | 文件 | 默认入口 |
|---|---|---|
| 工作秘书 | secretary.md | 独立Codex App Server；仅查询协调 |
| 交付负责人 | issue_owner.md | Codex或Claude Code |
| 子任务实现 | implementer.md | 独立会话或原负责人顺序Run |
| 正式审核／按需整体复盘 | reviewer.md | 新鲜独立Codex |
| 事实核实与综合 | verifier_fact.md | 独立Codex；修复须实际移交写权 |
| 影响核实 | verifier_impact.md | 独立Claude Code |
| PR接收／集成 | receiver.md | 独立Claude Code CLI |
| 外部技术解读／简化反思 | external_report.md | 已采用流程中的网页GPT |
| 用户路径验收 | acceptance.md | 已采用计划的执行分工 |

`tool_policy.json`里的接口名称是待实现的同序工具，不声称CLI自带。运行器实际落实角色、本人入口、停止／撤销、当前阶段门与原生权限的交集；不支持限制秘书shell时，不开放秘书控制模式。仅prompt自律不通过。

本轮公共新增：本人S、技术r、代理决定出处分开；按范围串行／停止；判断关联后果；文档三层与按需整体复盘。所有角色包括未改动的实现／核实／报告模板均加载本公共边界。

固定参考 `wlvh/coding-workflow@1772cd2c25bfc42b7a89cf38b35bf19d3dc22000`：Issue固化读 `zh/prompts/issue_agent.md`；正式审查读完整 `zh/prompts/pr_review_system.md`；循环读 `zh/docs/development_workflow/README.md`。不静默追随main，不以本地摘要替代失败的上游读取；目标有效政策按其范围优先核验。

### 编程工作流 v2 候选来源

在项目工作台的「AI 与角色设置」选择「查看编程工作流来源」，可核对当前提示来源和 `11cf57b34698e6f7b38ee73468e84103cde8f963` 候选的源包摘要、角色文件顺序与工程负责人提示全文。候选使用上游索引、README、采用说明和角色提示原件。候选原件独立存放在 `workflow-candidates/`。缺件、越界路径、未知协议或源包摘要不符时，来源核对失败，现行工作台仍可启动。查看来源只读。未启用新版的项目沿用旧缺省。首次采用固定该候选，通过已安装运行时的正式审查和配套验证后，才为项目的新工作切换默认。后续核对本次固定的上游 main 提交，需要发布包在 `workflow-candidates/releases.json` 登记其提交与源包 SHA-256，并在同名目录保留原件。与现行执行契约兼容且取得该源包的运行时证明后，用户可明确采用。旧工作及其续做沿各自固定的提示版本，安装时须保留在用版本。仓库开发政策及其适用范围见 [AGENTS.md](../AGENTS.md)。

结果保留自然语言与原证据；机器关联role/run/candidate/S/r/判断ID，不能代替语义正确。秘书只报操作与跟进；作者是交付建议，审核是代码判断，接收是当前组合判断，用户接受是成果选择。表现实测不自动扩大委托。
