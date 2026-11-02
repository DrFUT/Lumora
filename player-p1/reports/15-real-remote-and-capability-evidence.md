# 真实远程与媒体能力：验收补充

> 2026-10-26最后收口新增证据：用户本次实播确认声音可听但无电影画面，截图只有WebView测试文字。此前自动化PASS不等于可见渲染通过；本次视频FAIL、字幕/HDR效果BLOCKED。最新[收口及三份条件清单](16-p1-final-scope-review.md)、[分发义务](17-distribution-obligations.md)。

报告日期：2026-10-26（Asia/Shanghai）；实测证据内的时间为 2026-10-25 UTC。当前状态为 PARTIAL，提交审阅，不宣布 P1 结束。全部改动限定 `D:\MyCinema\player-p1\`；未修改 Player Core、主项目、PotPlayer 或生产数据库。只重编译隔离 `0.0.1` dev harness 以载入前端断言；未递增版本、生成正式包、上传归档或清理旧文件。

## 真实环境和安全边界

实际服务为 `http://127.0.0.1:5244/dav/`，AList v3.63.0，监听进程为实际 `alist.exe`。回环地址是本机部署的真实 WebDAV，不是模拟 Range 服务。普通 Windows Default 桌面执行；受限桌面仍不能可靠创建 WebView2。此前安全文件阻塞已解除：修复本机凭据读取脚本的 `Get-Acl` 自动加载问题，使用 .NET ACL 检查，在凭据所属普通用户上下文读取 CurrentUser DPAPI 文件。

生产目录仅作 readOnly 查询（不读取 source.config/秘密，不运行迁移），确认 source_id=4、library_id=4、work_id=8、media_file_id=13。请求传递真实业务标识；观看记录只写隔离 P1 SQLite。业务投影仍只有 work_id、media_file_id、played_at；内部 session_id 仅作幂等键，不是扩展自动续播。

凭据从本机受 ACL 保护的 DPAPI 文件经父子进程管道解密入内存；没有写入源码、报告、普通日志或命令行。`remote-session.mjs` 为实验传输适配器，只转发一个固定真实资源，绑定临时 loopback 端口；libmpv 收到无凭据 `/media` 地址。适配器转发真实 AList 字节和 Range，不合成视频或响应，不自动跟随 3xx，不转发凭据至其它 origin。审计仅含数字 Range、上游状态、字节数和时间。它未验收为正式安全代理：同机访问隔离、并发及超时硬化仍属未来交付事项。

## HTTP、播放与持久化步骤及结果

完整控制记录：[最终远程结果](../evidence/local/remote-acceptance-2026-10-25T06-41-57-780Z/result.json)。每项 Tauri 运行保存 request、frontend/open/engine/bridge/run-result、events.ndjson、SQLite、setup/stdout/stderr；索引保存结果 SHA-256：[本轮证据索引](../evidence/manifests/p1-targeted-20261026.json)。

| 项目 | 实际步骤与通过标准 | 实际结果 |
|---|---|---|
| 目录鉴权 | 无凭据 PROPFIND 被拒；安全文件鉴权后实际目录可读 | 401 / 207；目录发现和读媒体成功 |
| 首/中/尾 Range | 分别取 0–65535、1296102471–1296168006、2592139406–2592204941；要求 206、精确 Content-Range 和 65536 字节 | 三项通过，总长度 2592204942；响应样本 SHA-256 在结果中；没有用模拟响应 |
| 首次播放 | 真实前端 invoke open → Rust → libmpv → Core/EventBridge → SQLite；要求实际 4K、播放位置推进和记录关联一致 | PASS；3840×1608 HEVC，d3d11va 实际日志，work8/media13；started 和历史 1 条 |
| seek | 播放暂停/恢复后，依次跳 13%、51%、89%；命令成功、收到 playback-restart、距目标小于 3 秒且之后再前进至少 0.5 秒 | PASS；落点后的进度为 835.291667、3275.166667、5715.083333 秒；观察耗时约 1465、1158、967ms；上游请求跳至 332480239、1345021040、2304692405 等字节偏移并收到实际 206 |
| 断流 | started 后只中断本测试的传输连接；后续远距离 seek 逃离缓存；要求 error、无伪 ended、退出和库可读 | PASS（列明注入方式）；libmpv 原始 end-file reason=0，已知时长截断保护将其转成 error；没有停止 AList 或断开整机网络 |
| 恢复 | 恢复传输正常模式，显式重新打开媒体，复用首次隔离数据库；要求新 session、再次播放/seek 和重开读取 | PASS；同库 2 session / 2 历史 / 143 receipts；不是同会话自动重连，也不是续播 |
| 无效凭据 | started 后将本测试上游请求换为随机无效凭据并 seek；要求真实 401 和 error、无伪 ended | PASS（客户端凭据错误场景）；审计有真实 401；没有修改或吊销服务器管理员凭据 |
| 资源不存在 | 真实目标路径追加随机不存在后缀；要求真实 404、error、无 started/新历史 | PASS；上游 404，libmpv reason=4/error=-13；隔离库 0 历史 |

五个最终 harness：

- 正常：`tauri-bridge-remote-20261025T064200-d991a2`。
- 断流：`tauri-bridge-remote-disconnect-20261025T064238-63110f`。
- 同库恢复：`tauri-bridge-remote-20261025T064248-7be936`。
- 无效凭据：`tauri-bridge-remote-permission-20261025T064326-67e93d`（名字 permission 不代表服务端权限到期）。
- 不存在：`tauri-bridge-remote-missing-20261025T064335-0655aa`。

每次通过项包含真实 frontend IPC、request/session 关联、事件上下文、连续 sequence、唯一且最后出现的 terminal、该 session 的 SQLite work/media/played_at 精确核对、独立进程重开和两轮重放、两个子进程自然退出。自然结束 ended 的证据沿用已通过本地 EOF 场景，不把故障 EOF 当作自然结束证据。协议中的状态事件名是 `stateChanged`，对应任务书中的 state_changed。

## 修正与保留失败

首轮 `remote-acceptance-2026-10-25T06-31-26-211Z` 未通过：4K 属性在 stop 后读取变成空值；断流时已知 duration 被空属性覆写为 0，使原始 EOF 被误当正常结束。修正为在 stop 前取样并保留此前有效时长。截断保护只在本次远程 helper 的已知时长场景验证；接近结尾、未知时长、直播及正式 Engine Adapter 均未泛化验收。

第二轮 `remote-acceptance-2026-10-25T06-34-28-000Z` 的无效凭据场景因验收断言竞争失败：重放前后全库计数期间有真实 progress 插入。前端改查被重放的同一 event_id 前后各 1 条、replay=duplicate；独立进程在播放终止后仍执行全库计数核对。新增并发进度写入回归，确认真实并发生产发生且重放不增加 receipt。没有通过忽略重复事件来降低标准。

双音轨样本第一轮 `tauri-bridge-capabilities-20261025T064438-9ff8cd` 提前关闭、helper forced=true，具体外部关闭原因未定，保留 FAIL。第二轮媒体已正常完成，但运行器按系统 GBK 读取含中文轨道标题的 UTF-8 JSON，未生成 run-result，保留为运行器失败。显式 UTF-8 后第三轮通过；不能把早期失败改成 PASS。

## 媒体能力：引擎观察和实际效果分开

设备沿用 Windows 11 x64、RTX 5070 Laptop GPU；用户确认 Windows HDR 开启。两份样本来自本机实际文件，均只读，SHA-256 为实测全文件哈希。

| 样本 | 身份与步骤 | 实际结果和边界 |
|---|---|---|
| Dog.Day.Evening 双音轨 | 1838441071 bytes；SHA-256 `5217af25d62530114c7a1625d15eb2254951ce830ac4747dcee40b37ee12d820`；Tauri 播放约22秒，seek 600s，aid 1→2→1 | 最终 harness PASS，选中 ID 均实际变化、位置继续前进、WASAPI 输出参数存在；3840×1600 SDR，声音可听/语言正确性 NOT VERIFIED；[汇总](../evidence/local/local-capabilities-20261025T065717/result.json) |
| The.Wandering.Earth.II HDR/多轨 | 20898346521 bytes；SHA-256 `3b7c034ee9afcaad4e9d94f345e9b6b6184cd532b20d55e3a34271b51b47e347`；Tauri 播放约22秒，seek 600s，aid 1→2→1、sid 2→1→2 | 最终 harness PASS；D3D11 p010、bt.2020/PQ、Dolby Vision profile8 元数据、实际 d3d11va；选轨和进度观察通过。实际 HDR 屏幕输出、字幕可见/语言正确、声音可听均 NOT VERIFIED；[汇总](../evidence/local/local-capabilities-20261025T064725/result.json) 中仅 hdr-multi-track 行为本项证据，two-audio 失败另有最终复验 |

声音实际输出需要目标输出设备与听感确认或专用测量；HDR 需要目标显示器实际输出/色彩链路证据；字幕需要画面确认。当前只获取内容/引擎属性，未核对输出 swapchain/HDR 元数据或光学测量，也不能仅凭 Windows HDR 开启宣称 HDR 生效。

## 依赖与交付

[PE 依赖清单](../evidence/manifests/dependency-inventory-20261025.json) 记录确切上游 URL、DLL/原压缩包 SHA-256、x64 PE、47 个直接 import、0 个 delay import。包含 Windows API/UCRT 和 vulkan-1.dll；实际运行模块快照另存最终 engine-result（正常远程运行观察 94 个模块）。静态表不包含 LoadLibrary 动态依赖和静态链接组件；一次运行快照不代表所有能力。未取得足够许可证/NOTICE/对应源码材料，NOT CLEARED，不据此发布。

回归：9 项单元 + 5 项集成通过（含新增并发 IPC 重放），隔离 dev rebuild 通过。日志为 `remote-followup-unit-20261025.txt`、`remote-followup-integration-20261025.txt`、`targeted-debug-rebuild-20261025.txt`，均在 evidence/manifests。没有重复构建主项目。

## 仍需条件与未解决项

1. 服务端真实权限吊销/短期凭据到期：NOT VERIFIED；需要可安全失效的专用测试身份/资源和明确服务端策略，不改当前管理员权限。
2. 自动同 session 断线恢复、网络长时间停顿、直播/未知时长和近 EOF：NOT VERIFIED；目前恢复策略只有显式新会话重开。
3. 401/404 在业务端仍统一 `ENGINE_PLAYBACK_FAILED`、retryable=false；HTTP 状态仅在脱敏传输审计可区分。权限专用业务错误码/受控重试策略尚未交付。
4. 声音听感、HDR 实际显示、字幕可见和音轨语言正确：NOT VERIFIED；适用本机样本已找到，不再报告缺样本。
5. 完整前端播放控制面板/实时 Tauri 事件订阅、Rust 宿主强杀/断电、长时间压力和分发合规：未验收，不从 harness 自动测试推断。
6. 受限桌面启动及第一份双音轨样本首次提前关闭原因仍未完全确定；当前可用性结论限普通目标桌面和列明运行。

先由用户审阅报告及本地证据，再决定补验或下一阶段；当前没有执行 P3 集成。
