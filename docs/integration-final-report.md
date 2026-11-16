# Lumora × Jarvis 正式融合工程交付

**最终状态：PARTIAL**。v1.1.1 稳定架构上的主体融合完成，真实 Windows Tauri/WebView2 与同进程 libmpv 核心验收通过；完整 Desktop 浏览器回归、真实外部模型和部署验收尚未收口。本交付是隔离的 **1.1.2 开发候选**，不是正式 Release。

## 工作区、来源与提交

- 新 Worktree：`D:\MyCinema.worktrees\lumora-jarvis-integration`
- 新分支：`integration/lumora-jarvis-v1.1.1`
- 正式基线：`v1.1.1` / `76f5b5d8f2fdb2255f8d054005919cd22dc1107f`
- Jarvis 来源：Stage3.6 实现`78bfca0`，交付`695af0789c97a770c730d5d06a00f059f2fba3f8`；只迁移已提交模块。

| 阶段 | 独立本地提交 |
| --- | --- |
| A 基线保护 | `8d53804` |
| B 能力迁移 | `9ea67f5` |
| C 正式 Player API | `66c673f` |
| D 统一应用 | `73f225a` |
| E 真实验收 | `3453a9d` |
| F 交付 | 本报告所在 `docs(integration): deliver partial 1.1.2 candidate and final audit` 提交，以git log查询完整SHA |

## 运行交付

完整目录：`D:\MyCinema.worktrees\lumora-jarvis-integration\output\integration\Lumora-Jarvis-1.1.2-dev-51b7c6b2cf79`

新 exe：`D:\MyCinema.worktrees\lumora-jarvis-integration\output\integration\Lumora-Jarvis-1.1.2-dev-51b7c6b2cf79\app.exe`

文件版本/产品版本：`1.1.2`；产品名称`Lumora Jarvis Integration`；隔离标识`com.lumora.jarvis.integration`。

SHA-256（app.exe）：

```text
51b7c6b2cf79091160e61195d5a471b42ff9955e78fa86d1fb6145291f959a28
```

直接运行完整目录中的 app.exe；保留旁边 service/repository/scanner/runtime/migrations/player-p0/licenses 等资源，不能只搬一个exe。程序默认进入 Lumora，点击内嵌像素角色或 Jarvis 入口打开 Assistant；模型在设置中配置。包内自带正式版本对应的 Node 与 libmpv，不依赖 Player.exe/Python。仍需 Windows WebView2。默认使用新的隔离应用资料目录；没有把旧用户数据库/凭据自动复制或迁移。

应用源码在`73f225a`固定，之后仅增加测试/文档/打包脚本。本次只有一次新应用构建；构建命令和640项资源哈希见 [构建记录](integration-evidence/delivery-build-record.json)，交付目录所有已列文件再次核对无差异，见 [最终核验](integration-evidence/delivery-final-verification.json)。应用输入哈希见 [源码指纹](integration-evidence/application-source-hashes.json)。不是签名安装包，不是可自动升级的正式版本。

## 实现与边界

迁入29个 Jarvis 自有模块：Assistant多会话/ConversationEngine、OpenAI-compatible Provider与SSE、取消/超时/错误恢复、上下文隔离、SQLite对话/任务/偏好持久化；Companion三形态和六态、位置/置顶/主题/减少动画；Intelligence应用/媒体上下文、封闭Schema能力注册、权限确认、任务/意图解析、多轮媒体引用和结果反馈；DPAPI凭据存储、脱敏和重放保护。

共享模块采用最小增量：正式媒体领域查询、主窗导航facade、Jarvis命令与Core、生成前端资产和退出协调。原生播放器actor、Cinema UI V2、正式历史事务、源验证、扫描、搜索/剧照、更新器及启动器保留。最终共享服务相对基线的逻辑增量可由git diff核对；阶段B的CRLF噪音在D恢复为基线格式。完整文件清单见 [迁移清单](integration-evidence/migration-file-list.txt)。

正式控制链：`Capability Registry → Jarvis Playback Adapter → playback_status / playback_control / play_launch → Lumora PlayerManager → 同进程 libmpv`。没有第二个长期Jarvis进程/播放器实例，没有直接操纵HWND/mpv，没有新增独立播放器IPC。官方播放事件同步Jarvis；播放替换在原open_gate内核验预期会话，保留原始媒体文件ID。静音独立API延期，未伪造完成。

## 验收与限制

- PASS：Node93/93；原有Cloud独立Node41/41；Rust92 passed、26 ignored、0 failed。
- PASS：真实Assistant/Companion38/38，含DPAPI、SSE、六态/三形态、窗口关闭、输入/设置、错误/取消、恢复；仅60秒形态切换观察。
- PASS：交付目录自动发现自带运行时后，真实播放器33/33。真实视频可见；同PID加载libmpv；Cinema按钮暂停/恢复和信息面板；Jarvis查询/暂停/恢复/跳转/音量/停止、确认、切片、EOF、事件、历史及播放中退出。
- FAIL/未收口：Desktop全套54/62；23项对照范围基线21/23，融合复验20/23。融合复验有3项body.booting超时；单项诊断通过。基线也有旧playback_update断言与wheel超时，不足以宣称全部失败均为基线问题，完整Desktop回归仍PARTIAL。
- BLOCKED：真实外部模型凭据缺失，本地SSE明确是协议fixture。
- NOT TESTED：全新Windows、安装升级、真实外部WebDAV、HDR/复杂媒体全覆盖、长时间运行、多显示器/DPI切换、极端并发时序。

[完整测试与截图报告](integration-stage-e-real-acceptance.md)保留所有失败重试，不用Mock或浏览器结果替代原生验收。[独立审查](integration-evidence/final-code-review.md)没有确认的Critical/Important缺陷，但明确列出未独立验证范围，不等于生产就绪。

## 保护结果

主仓库仍为`feature/lumora-tv-mode` / `7a0e0f58527986e3c9146bf8561b8032e3ede738`，原Jarvis仍为`feature/lumora-jarvis-desktop` / `695af0789c97a770c730d5d06a00f059f2fba3f8`。两个工作区的HEAD/分支/索引/所有原未提交状态未变，303+329个受保护文件哈希未变，v1.1.1 Tag未变。见 [保护核验](integration-evidence/protection-final.json)。TV Mode没有开发修改；基线已有缺失的tv-gate0引用原样保留。未覆盖/删除遗留输出，未执行reset/clean/stash/merge/rebase/cherry-pick，未推送/上传/发布；保留两个原工作区与新研发分支。

## 已作决策与代价

1. 按用户自主执行授权完成设计/计划与实施，不重复等待可逆工程步骤确认；所有新实现限新Worktree。代价：日常实现选择由代理记录，最终仍需用户验收。
2. 保留用户可选的后台Companion；显式退出始终走正式有序清理，默认关闭主窗行为保持。代价：后台选项开启时主窗关闭只收起，用户需使用退出结束应用。
3. 不改旧Desktop断言来强行变绿，也不修冻结TV资源引用；保留失败并标记PARTIAL。代价：完整Desktop稳定回归未闭环。
4. 独立审查未验证的运行时边界继续标记NOT TESTED/BLOCKED，不借无缺陷意见升级CLOSED。代价：本候选不能据此直接当作生产融合发布版。

## 下一阶段建议（未执行）

先稳定定位Desktop启动超时并更新与正式历史所有权不符的旧测试；然后由用户配置可用模型凭据，进行真实外部模型及多轮媒体操作验收；补并发时序/多屏DPI/真实WebDAV/较长播放回归。只有这些关键闭环验收完成，才评估正式标识/原用户资料兼容、安装升级及发布计划。任何合并、推送和发布需下一阶段授权，本次到此停止。
