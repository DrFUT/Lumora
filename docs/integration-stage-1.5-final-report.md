# Lumora 1.1.2 — Integration Stage 1.5发布决策

**最终结论：BLOCKED。当前RC1不具备正式发布条件。**

关键原因是发现安装升级契约缺陷：正式1.1.1写入MyCinema安装记录，RC1只按Lumora名称查找，无法正常识别旧安装及恢复旧目录。完整隔离Windows安装/升级/卸载也未完成。Cinema隐藏后鼠标重新显示还有未明失败，最后几轮前台被其他应用占用，剩余交互不能确认通过。

这不表示整个Jarvis或播放器不可用：本轮真实Desktop14/14、Assistant/Companion38/38、Player正式链路31项、相关Node68/68通过；真实旧版程序生成数据的副本兼容/完整备份回退补充检查21/21通过。不能用这些结果跨过安装交付门槛。

## 提交、工作区和产物

- Worktree：`D:\MyCinema.worktrees\lumora-jarvis-integration`；分支 `integration/lumora-jarvis-v1.1.1`。
- Stage1.5起点：`21b81b39db6dcdd95abb67e091327e553eb207ce`。
- 验收工具实现提交：`d8a20d7f7d76286f3ab2cfc1f49c56a67b32e09a`；最终验收工具代码提交：`b4196be058fc469d6006541ed75b4529f2b3a4e3`（仅规范上述新增脚本行尾，无语义变更）。报告交付提交由本分支最后git log记录，末次交付核验见closeout.json。
- **实际RC1应用源码输入仍为 `13f8d01930c1beb72e56510ca69d542127a2c6de`**，版本1.1.2。没有新构建，没有用验收工具提交冒充二进制来源。
- 当前变更只涉及新增验收工具/测试、计划ledger及七份报告和证据。原产品、TV、正式Service/API、SQL迁移没有改变。完整文件清单见integration-stage15-evidence/changed-files-final.txt；原changed-files.txt保留为早期目录摘要。
- 提交前起始工作区干净；交付后tracked状态由closeout记录。所有本轮新原始日志、截图、临时数据和备份保留；大体积原始运行数据在本机证据目录保留，不作为应用资源打包。

完整RC1目录：`D:\MyCinema.worktrees\lumora-jarvis-integration\output\release-candidate\Lumora-1.1.2-rc1\`，644文件，原file-manifest.json列其余643项，逐文件核验无变化。

| 文件 | SHA-256 |
|---|---|
| portable/app.exe | 71be06e8eb6b3df626a46d31efa7778cbdb678e9dc265698f5a88e73f6c6402c |
| installer/Lumora_1.1.2_x64-setup.exe | 0bca00e56751832b59ff9c4c00887c26277543c927d5d34c0739f4d18f549a51 |
| file-manifest.json | 6719bddb45287ac7d3a8d5f9031d055cfce682bc754ed1da35b9b437b50e7c3e |

Stage1.2开发包仍为完整641文件，exe仍 `0d153c944b4b7ba3696debb0d83f4e56b1dabfc88c62bb8913a4802c45d006e6`。未覆盖、删除、重签或只留下裸exe。

## 验收决策表

| 用户交付门槛 | 本轮结论 |
|---|---|
| Cinema前台核心按钮、信息、Seek、静音、全屏和部分键盘 | 多项真实PASS，详见1.5.1；未完整收口 |
| 隐藏后鼠标唤醒、音量滑块、完整组合切换 | 保留05唤醒FAIL（原因未明）；最终前台BLOCKED；滑块NOT TESTED |
| Windows首次安装 | BLOCKED：没有确认的隔离Windows用户/VM |
| 正式1.1.1→RC1安装器覆盖升级 | BLOCKED：静态发现旧安装识别缺陷，且缺隔离环境 |
| 卸载及数据保留实测 | BLOCKED；静态策略不主动删除独立AppData，不能代替实际验收 |
| 真实1.1.1数据读取兼容 | 补充PASS21/21；官方旧payload真实生成、非手工伪造库；不是已安装版本升级 |
| 完整备份及回退 | 补充PASS；220文件完整appdata+WebView Profile，新旧程序有序退出及已观察子进程身份消失，独立副本恢复旧应用 |
| 真实WebDAV/DPAPI存量凭据升级 | NOT TESTED；仅无认证测试配置，无虚假个人凭据 |
| 应用、launcher、安装器签名 | 全部Authenticode NotSigned |
| 分发策略 | 待用户选择可信签名服务/证书或接受未签名、安装包/便携包和分发目标；未上传 |
| 自动更新 | RC endpoints为空、artifacts关闭；未启用远端更新 |
| 外部真实模型 | BLOCKED：无已配置真实凭据；本地SSE不冒充真实AI |

## 关键证据和普通用户风险

安装缺陷的直接依据是两个真实渲染NSIS脚本中PRODUCTNAME、UNINSTKEY、MANUPRODUCTKEY及目录恢复调用；同BUNDLEID只用于互斥等，不能替代旧安装发现。普通用户可能得到新目录/新卸载项与旧版并存，而不是预期覆盖升级。尚无实际用户数据丢失证据，不能宣称发生过丢失。建议先确定稳定安装身份/明确兼容迁移策略，再用独立RC2在隔离环境实测；本阶段未猜测性修改安装架构或覆盖RC1。

Cinema旧脚本把合法的owned controls前台错判为host未获焦点；这一测试假设已定位并改进新工具。但后来实际前台属于其他应用时仍拒绝输入；没有抢夺/绕过Windows保护。05隐藏唤醒超时不能因为后来遇到环境阻塞就抹去，也没有证据允许把它标为已修复。

最终数据证据在 `output/playwright/stage15-authentic-data-06`。备份及回退根目录为 `.integration-runtime/stage15-data-TBS90E`，原备份immutable-backup、升级rc1-working-copy、恢复rollback-copy均保留；backup-manifest.json记录220项SHA。原库schema10、所有表行/结构、完整localStorage键值、player.json在RC一致，Jarvis独立新建；旧库无Jarvis。此前成功04和失败各轮的数据/备份也未清理。

当前只在本机Windows/WebView2组合验证；干净Windows、安装升级、缺WebView2、真实外部账户、硬件输入/多DPI矩阵仍不完整。签名和SmartScreen信誉没有完成；不能承诺普通用户首次运行无提示。历史30分钟稳定性和30/30启动仍是历史范围，不是本轮新增结果。

## 保护与停止

主仓库仍为 `7a0e0f58527986e3c9146bf8561b8032e3ede738` / feature/lumora-tv-mode；原Jarvis仍为 `695af0789c97a770c730d5d06a00f059f2fba3f8`。本轮前后工作区状态/指纹、旧包、新RC、Tags全部相同；768应用构建输入无差异。证据见protection-before/final.json及verification-summary.json。

七份分阶段报告1.5.0–1.5.5及本报告均提供；最终独立只读审查记录另附final-review.md。未创建证书、安装隔离账户、修改真实用户数据、进行merge/push/发布/正式Tag或自动更新。保留全部Worktree、包、证据和备份，到此停止。

独立审查未发现本轮新增的必须修复问题或需延期的轻微问题；复核644/641包文件、768构建输入、151份证据及220备份文件无差异，确认BLOCKED依据成立。审查未判定的NSIS/硬件鼠标/跨用户凭据/外部模型/可信签名继续保留现有未验收边界；代价是不能解除发布门槛。

本轮执行决策：遵照明确保护规则保留skill临时工作目录（代价是磁盘占用）；不上传/清理/递增候选版本（代价是正式发布另需授权）；没有隔离Windows环境时只做明确标注的官方payload补充检查（代价是安装级用户安全仍未验收）；Windows拒绝前台归属时停止输入（代价是Cinema剩余交互无法完成）。这些限制不能换算为PASS。
