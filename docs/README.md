# 文档索引

| 文档 | 路径 | 说明 |
|---|---|---|
| 项目工作原理与工作流 | [项目工作原理与工作流.md](项目工作原理与工作流.md) | 面向维护者：目录结构、核心模块、启动时序、关键业务流程、数据流转、配置项与代码阅读要点（基于 v2.2.5 实现） |
| 方案（总设计） | [plan/方案.md](plan/方案.md) | 架构、模块划分、网络与会话策略、里程碑与验收标准 |
| 小组件执行方案 | [plan/小组件执行方案.md](plan/小组件执行方案.md) | 2x2 / 4x2 / 4x4 桌面组件的布局、数据契约与实现细节 |
| 报告索引（审查 / 修复 / 验证 / 评估） | [reports/README.md](reports/README.md) | 全部报告的时间线、范围、状态（现行 / 阶段快照 / 历史）与建议阅读顺序 |
| 保持登录方案 | [superpowers/specs/2026-11-24-keep-alive-design.md](superpowers/specs/2026-11-24-keep-alive-design.md) | 保活现状权威版：状态机、判定表、失效先换票、30 分钟/3 小时退避、失败矩阵、排障与决策点（已实现，含 2.2.3 后台换票） |
| 登录态保持方案 | [superpowers/specs/2026-11-09-session-resilience-design.md](superpowers/specs/2026-11-09-session-resilience-design.md) | 静默重登、失效保留缓存、前台补保活与可观测（已实现：P0 与可观测已落地，2.2.3 补上前台补保活） |
| 设计规格 | [superpowers/specs/](superpowers/specs/) | 按功能拆分的实现规格（首启免责声明、课表变更提醒、更新检查与反馈等） |
| 发布流程 | [发布流程.md](发布流程.md) | 版本号、测试、打包、验签、源码仓库 Releases 发布与真机验证清单 |
| 视觉预览 | [previews/](previews/) | 桌面组件样式预览 HTML，仅用于视觉确认，不参与打包 |

维护约定：

- 新增功能先写 `superpowers/specs/` 设计规格，实现后同步 `plan/方案.md` 对应章节。
- 真机验证结论统一追加到 `reports/真机验证报告-20261027.md`。
- 新增报告或被替代时，同步更新 `reports/README.md` 的索引与状态。
- 文档移动或重命名时，同步更新引用路径与本文档索引。
