# P1 字幕及断线恢复视觉验收：PASS

日期：2026-10-31。**本轮两项视觉验收 PASS，P1 总体仍 PARTIAL。** 未宣布 P1 完成，未授权 P3 或正式分发。

## 验收对象与结果

使用原指定构建 `out/recovery-reviewed-20261031/debug/lumora-player-p1-tauri.exe`，启动前及截图窗口核验 SHA-256 均为：

```text
0dc39e91f98ecbf5e53d2133a1a93ad48cd1a8ddc6dd358fd441a3d8f4f25c3d
```

本轮 run ID：`2735d2bd-066e-4ce1-a33c-c56db2b76ff3`。全部原始证据：`evidence/local/final-visual-confirmed-cue-hdr-Klru8w/`。

| 验收项 | 最终结论 | 实际证据 |
|---|---|---|
| sid=1 / sid=2 / 禁用字幕画面对照 | **PASS** | 相同电影、相同 session、同一 602.708 秒暂停帧，分别可见英文、中文、无字幕；UI 与引擎选择一致 |
| 可控断线后显式重开的视频可见性 | **PASS** | 核实并终止本次 helper 后 ENGINE_DISCONNECTED、engine={}、UI 轨道清空；重开产生新 session、新 helper/视频 HWND，实际电影画面与中文字幕重新可见 |

四张图均经图像查看工具逐张实际审阅，未使用后台截图、其他窗口截图或引擎成功通知代替画面证据。报告28/29的前台失败和不足以验收的 600 秒截图仍保留，为历史尝试，不被本次 PASS 覆盖。

## 实际命令与隔离

用户回复继续后，先核对无已有 P1 进程，再核对构建哈希，执行原已保存驱动，无代码改动：

```text
node --experimental-strip-types --experimental-sqlite .rc-runtime/p1-final-visual-20261031-r2.mjs D:/MyCinema/player-p1/out/recovery-reviewed-20261031/debug/lumora-player-p1-tauri.exe hdr
```

驱动退出码 0，GUI 退出码 0。raw `result.json` 的 PARTIAL / 图片 NOT VERIFIED 是采集结束、图像审阅之前的保守状态，**原文件保持不变**；独立 `visual-review.json`、`acceptance-verdict.json` 及本报告记录后续视觉复核 PASS。

沿用既有真实 HDR 多字幕媒体；绝对路径、URI、上下文保存在本地 request/result 中。媒体 SHA-256 引用先前基线 `3b7c034ee9afcaad4e9d94f345e9b6b6184cd532b20d55e3a34271b51b47e347`，没有重新声称本轮计算了整个大文件哈希。work_id=101，media_file_id=202，episode_id=null。

本轮唯一目录内独立创建合成 SQLite、APPDATA/LOCALAPPDATA、TEMP/TMP、WebView、请求及日志，复用明确指定的 Node、Python、helper 和 libmpv。没有打开真实业务库、执行生产 migration 0009、重验迁移或重新审计历史链路。

## 目标窗口及截图身份

目标 Tauri PID **48024**，创建时间 `2026-10-31T14:10:04.8926266Z`，主 HWND **3280324**，标题 `Lumora Player P1`，窗口类 `Tauri Window`。四次截图前后均为该窗口处于前台；截图采集时通过既有 native mpv 窗口与 3×3 遮挡命中检查。

字幕对照 session：`312c4238-d503-4345-91bc-8ca5e475d94a`；helper PID **48868**、native mpv HWND **10685372**。核对 helper 父 PID=48024、Python 映像、创建时间及同媒体启动参数；native HWND 的 PID 与 helper 一致。

三张对照及恢复截图均请求 seek=602.7 秒，实际媒体帧时间前后均 **602.708 秒**，暂停状态。UI 选择与引擎 selected 标记同步：

| 图像 | UI 当前值 | 引擎 sid / selected sub IDs | UTC 采集完成时间 | 实际图像审阅 |
|---|---|---|---|---|
| `subtitle-sid-1.png` | `1` | `1` / `[1]` | 14:10:12.087Z | 相同女记者电影画面，英文 “Don't worry.” 清晰可见 |
| `subtitle-sid-2.png` | `2` | `2` / `[2]` | 14:10:14.647Z | 相同电影画面，中文字幕“放心吧 师傅”“来自全球三十三国的”可见，英文不再显示 |
| `subtitles-disabled.png` | 空值 | `no` / `[]` | 14:10:17.152Z | 相同电影画面，没有前两张字幕文字 |
| `recovered-sid-2.png` | `2` | `2` / `[2]` | 14:10:23.419Z | 新 helper 重开后，真实电影画面和中文字幕再次可见 |

每张图的 `*-evidence.json` 保存媒体标识、实际前后时间、UI 值、引擎 sid/selected、session、主窗/native 窗口及 helper 身份；`*-window.json` 和 `*-after-window.json` 保存采集前后核验，`*-capture.log` 保存采集命令输出。不是仅凭 PNG 文件存在判断成功。

| 图片 | SHA-256 |
|---|---|
| `subtitle-sid-1.png` | `9448d9a8fcdb24847f29a293ea07fc99b60642128b5d259d1ce520bfa747c24f` |
| `subtitle-sid-2.png` | `e192818d6ff921b99813f9346cf6c87ce75c7b8a9d7eb5ccc9ab659c9901ed95` |
| `subtitles-disabled.png` | `dc5ecf29df51502c5c8a9f91b76342f98271a4e3f0403708ab966843c2970d69` |
| `recovered-sid-2.png` | `1455e0398f918d3e5dfbcd130c7023770a26f4d9d44355f134b291274c209007` |

## 可控断线、清空与重开时间线

1. `14:10:17.607Z`：原 session paused，位置 602.708 秒，sid=no，8 条 track-list；主窗 PID/HWND 保持不变。
2. `14:10:18.211Z`：通过已验证方式终止本次 helper PID 48868。注入前核对父 PID、映像路径、脚本/媒体参数和创建时间，使用取得的进程句柄；CIM/句柄创建时间差为 3 个 100ns ticks，处于既有小于 1 微秒的 API 表示精度门槛内。不是按映像名结束进程。
3. `14:10:18.523Z`：原 session state=error、error.code=ENGINE_DISCONNECTED、engine={}；UI 音轨/字幕 ID 列表和值均清空，字幕禁用，允许重新打开。断线快照不保留旧媒体时间，位置在此状态不可用。
4. 显式点击同一 Open 入口，重新打开相同媒体。新 session **909b4dee-345b-4857-8ea2-1d254c4794b8**；新 helper PID **43436**，创建时间 `14:10:18.528246Z`；native mpv HWND **5180578**。主 Tauri 窗口仍为 PID 48024、HWND 3280324。
5. `14:10:21.506Z` 至 `14:10:23.419Z`：重开后 track-list 重新加载 8 条，UI sid=2、引擎 sid=2、selected=[2]，实际位置 602.708 秒，error=null。恢复截图实际可见视频与中文字幕，因此恢复可见性 PASS。

这是**可控 helper 终止注入与显式新 session 恢复**，不是自发崩溃，不是自动重连或自动续播验收。

## 证据分类及 P1 剩余缺口

| 类别 | 状态及边界 |
|---|---|
| 代码测试 | 报告27历史 25/25 Node、6/6 Python、4/4 Rust PASS，本轮没有重跑全量测试 |
| 真实 GUI 轨道状态 | 既有 PASS 保留，本轮另记录 sid=1/2/no 与实际截图的一致性 |
| 可控故障注入 | 本轮实际执行一次并通过，记录 ENGINE_DISCONNECTED、清空与显式重开 |
| 真实视觉 | 本轮两项 PASS，仅上述媒体、轨道、固定时间和受控恢复范围 |
| 音频/音轨实际听感 | **BLOCKED / NOT VERIFIED，继续冻结**；不改变已有音频结论或系统/日常配置 |
| 自发引擎崩溃、原生可信鼠标/键盘输入 | **NOT VERIFIED**；DOM 自动化和可控终止不代替这些证据 |
| HDR 实际显示、不同字幕格式/其他媒体覆盖 | **NOT VERIFIED**；不能由本片可见图像、PGS 切换或 GPU 属性推断通用支持 |
| 网络长停顿、睡眠/设备切换、更长时间稳定性、专用身份凭据吊销 | 保留既有报告23的未验证/阻塞范围，本轮不扩展或重测；既有 30 分钟有限范围 PASS 不重复执行 |
| 自动重连、自动续播、实际 AI 功能 | 本轮未实现、未验证，不作为已支持能力；不因视觉通过擅自扩展 P1 范围 |
| 正式分发 | **NOT CLEARED**；许可证/完整依赖与运行时分发义务独立于本轮视觉 PASS |

上述是既有记录与本轮增量结果的缺口盘点，不是新一轮全面审计。旧报告的生产 IPC 阻塞属于历史阶段，**不据此重开已经完成的生产播放、IPC、历史和事务工作**。P1 隔离投影也不因此视为主项目能力或跨系统 exactly-once。

## 收尾及保护

宿主通过 p1_close 正常退出，无强制 host 清理。收尾只读查询没有发现 P1/mpv/PotPlayer 或此次隔离 helper 残留。未操作其他应用或用户播放器进程。

Git status 运行前后相同；分支仍 feature/lumora-tv-mode、HEAD 7a0e0f58527986e3c9146bf8561b8032e3ede738。staged 仍为 `.gitignore` 和 `docs/adr/ADR-0035-lumora-cloud-boundaries.md`。本轮不改产品代码、不构建、不重跑长时/全量测试、不 reset/clean/stash、不暂存/合并/发布。

更新 PLAN/README；新增本报告、独立视觉复核/结论和 `evidence/manifests/p1-visual-pass-20261031.json`。所有旧报告、失败证据、旧 manifest 和二进制保留。旧 manifest 的 PLAN/README 哈希表示其历史快照，新索引记录当前文档哈希。P0/P1 受 `.git/info/exclude:2 /*` 忽略，`.rc-runtime` 受 `.gitignore:23 /.rc-runtime/` 忽略，未修改忽略规则。

下一步是审阅 P1 剩余验收范围与优先级；音频仍冻结，不自动开展新验收、P3 集成或分发。
