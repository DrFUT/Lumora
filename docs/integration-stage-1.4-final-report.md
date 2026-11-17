# Lumora 1.1.2 — Integration Stage 1.4 发布候选评估

**最终结论：PARTIAL。RC1 已完成构建和主体真实验收；尚不建议正式发布。**

日期2026-11-17。Worktree `D:\MyCinema.worktrees\lumora-jarvis-integration`，分支 `integration/lumora-jarvis-v1.1.1`。起点3125c59；应用构建输入提交 `13f8d01930c1beb72e56510ca69d542127a2c6de`；其后仅验收脚本/证据/报告，本轮无应用业务代码、TV Mode或数据库迁移修改。报告交付提交由当前分支git log记录。

## 发布门槛逐项结论

1. **fixture修复：完成。** 正式receipt写入契约来自28e17ea；旧fixture原文及本轮原样失败日志保留。现fixture精确模拟historySaved和不可变historyEvent，不修改产品迎合夹具。原用例业务断言保留，DTO字段路径改为正式event.episode_id，补充已保存不重复写和补偿失败反馈。修复后原失败用例及相关receipt测试通过。这是fixture修复，不能反称旧fixture原断言通过。
2. **Desktop最新全集：67/67 PASS。** 审查修正后四Worker全量67项（原62+本阶段5项）全部通过，详见full-w4-reviewed.log；原断言和30秒总预算保留。此前串行/四Worker各63PASS/1FAIL的原日志保留，失败是horizontal-common.spec.ts:34全流程拖拽预算超时，该测试未修改。本轮最终重跑通过不代表这一间歇性超时的根因已经修复，仍保留性能/环境不确定性。Node94/94、Cloud41/41、Rust92PASS/26ignored，ignored不计PASS。
3. **并发booting根因：已定位其中一条具体链路。** Python默认backlog5 → 并发本机脚本连接被拒绝 → app.js未加载/init未定义 → booting。相同4Worker×2对照：队列5为30/34，队列128为34/34；独立persistent profile17/17。另查明闲置导航pointer-events与Playwright点击前命中检查冲突，以真实鼠标移动唤醒修复测试。此前累计交互超时在最后全量中未复现，原因未完全定位，不宣称所有并发边界已解决。
4. **真实产品启动：本轮未观察到booting失败。** 原Stage12控制6/6、RC1新Profile6/6、隔离launcher版本化布局2/2。历史Stage1.3的30/30另列，不冒充本轮。日志中的冻结TV缺失module和WebView2退出类注销1412仍保留，旧包控制组也存在。
5. **RC1构建：成功。** Lumora/1.1.2/com.mycinema.app，release优化、正式同进程libmpv及Player Service、Cinema UI V2、内置Jarvis完整保留。644文件及逐文件SHA校验一致。无Player.exe/Python、用户数据库、凭据、测试脚本或日志被打入包。
6. **RC1真实运行：完成主体。** Desktop经审查强化目标页面断言后14/14；Assistant/Companion38/38（含本地SSE取消/超时/错误/持久化/三形态/后台与退出）；新Profile启动6/6。测试使用正式release数据目录和包内Node/服务/mpv，而非debug覆盖或浏览器预览。
7. **真实播放器：31PASS、1组BLOCKED。** 实际视频显示、同PID libmpv、Jarvis全部正式控制和事件/EOF/历史/退出均通过；Cinema前台按钮及信息面板检查因 `App-owned HWND foreground blocked` 未完成。保留Stage1.2真实33/33为历史证据，不伪称本轮33/33。真实视频HWND截图已目视检查。
8. **签名：NotSigned。** exe和NSIS没有Authenticode签名；不伪造、不请求或生成假证书。
9. **外部模型：BLOCKED。** 没有已配置的真实Provider凭据。38项原生测试使用明确标注的本地HTTP/SSE协议夹具，不代表真实模型验收。
10. **普通用户风险：仍有重要验证缺口。** 尚未执行完整NSIS首次安装/升级/卸载及已有1.1.1数据下的升级验证、全新Windows缺失WebView2场景；当前RC updater endpoint为空，只用于本地候选，不能宣称线上更新已准备好。单机未复现启动失败不覆盖所有系统/驱动。
11. **正式发布条件：尚未充分满足。** 需要说明横向拖拽间歇性超时边界、完成Cinema前台真实交互、安装升级/卸载及数据保留验证，并由用户决定签名和分发策略。不得因为历史33/33或本轮主体通过就标READY。
12. **稳定性证据：历史可引用，边界明确。** Stage1.2连续1800005ms、60样本、0稳定性错误支持未改动的共同业务逻辑；本轮RC为新release身份/资源组合，未重跑30分钟，60秒Assistant短测不能替代。外部模型、多机/DPI/HDR、外部WebDAV仍各自独立受限。

## 本地候选产物

完整目录：`D:\MyCinema.worktrees\lumora-jarvis-integration\output\release-candidate\Lumora-1.1.2-rc1\`

| 产物 | SHA-256 |
|---|---|
| portable/app.exe | 71be06e8eb6b3df626a46d31efa7778cbdb678e9dc265698f5a88e73f6c6402c |
| installer/Lumora_1.1.2_x64-setup.exe | 0bca00e56751832b59ff9c4c00887c26277543c927d5d34c0739f4d18f549a51 |
| file-manifest.json | 6719bddb45287ac7d3a8d5f9031d055cfce682bc754ed1da35b9b437b50e7c3e |

保留整个portable资源目录；不能只复制app.exe。installer包含版本化payload，稳定入口launcher与payload/app.exe职责不同。包内有完整运行资源和许可证；系统仍需WebView2。RC本地留存，未上传GitHub或其它远端。

## 证据与保护

- 分阶段报告：integration-stage-1.4.0-release-baseline.md、1.4.1-fixture-contract-fix.md、1.4.2-playwright-concurrency.md、1.4.3-release-candidate.md、1.4.4-rc1-acceptance.md。
- 独立只读审查发现2项Important验收缺口，已完成一次修复：fixture返回独立receipt、冻结基准并快照参数，原地篡改RED→GREEN；新增缺失/畸形receipt反馈；原生频道验证正式状态、目标频道和可见视图。移除点击处理器的负面对照在旧harness仍错误通过，新harness正确拒绝，正常RC再测14/14。审查和修复证据见integration-stage14-evidence/final-review.md，详情20/20、最终全集67/67。旧结果/索引及对应脚本快照均保留。
- 新原始日志/索引/保护快照：docs/integration-stage14-evidence/；真实窗口/视频截图和JSON：output/playwright/stage14-rc1-*；所有原失败trace与日志保留。
- 主仓库仍为7a0e0f5/feature/lumora-tv-mode，277项源码指纹、HEAD及未提交状态未变；原Jarvis仍695af07，329项指纹及状态未变。Tags未变。
- Stage1.2包仍641文件，逐文件哈希完全不变，exe仍0d153c944b4b7ba3696debb0d83f4e56b1dabfc88c62bb8913a4802c45d006e6。
- 没有清理、覆盖旧输出、merge、push、发布、正式Tag或下一阶段工作。

## 执行决策与代价

用户明确RC1=1.1.2覆盖一般版本递增规则；不执行通用远端归档/清理，因为本阶段禁止发布及删旧文件。若把RC误当正式版，会错误跨过尚未完成的验收门槛；因此完整包和报告均标为本地候选。

保留全部ledger和证据，覆盖skill默认清理步骤。采用原正式identifier但仅用独立数据目录测试，未验证存量用户数据升级；该成本列为发布前缺口。通过独立stage14测试配置验证，未暗改默认历史测试入口；其旧server并发限制仍可能出现，不能对默认入口承诺全绿。

到此停止，等待用户的正式发布或后续验收授权；不自动进入发布阶段。

最后核验：protection-final.json确认原主仓库/原Jarvis的HEAD、分支、未提交状态及源码指纹未变；Stage1.2完整641文件未变；RC644文件、全部768构建输入无差异。final-verification-reviewed.json记录最后67/67、20/20及原生14/14，工作区交付检查见本分支最后提交。变更清单为integration-stage14-evidence/changed-files.txt（审查前范围）及最后审查修复提交，仅测试与文档。
