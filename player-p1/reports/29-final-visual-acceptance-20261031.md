# P1 最终视觉验收执行结果

日期：2026-10-31。P1 保持 **PARTIAL**，未宣布完成。

| 本轮验收项 | 结论 | 实际证据范围 |
|---|---|---|
| sid=1 / sid=2 / 关闭字幕画面对照 | **BLOCKED / NOT VERIFIED** | 取得一张已核实目标窗口的真实电影截图，但该时间点没有字幕；下一张因前台丢失被拒绝。更换到有字幕包的候选时间后，等待手动前台切换超时，未继续播放或截图 |
| 可控断线恢复后视频真实可见 | **BLOCKED / NOT VERIFIED** | 本轮未执行故障注入或重开，不用既有引擎状态 PASS 代替恢复画面证据 |

## 对象与隔离

实际二进制：`out/recovery-reviewed-20261031/debug/lumora-player-p1-tauri.exe`。

启动前、运行窗口检查及收尾索引均核对 SHA-256：`0dc39e91f98ecbf5e53d2133a1a93ad48cd1a8ddc6dd358fd441a3d8f4f25c3d`。没有构建新二进制。

使用既有真实 HDR 多字幕电影，实际路径保存在本地 request/result，不复制或修改媒体。媒体身份 SHA-256 引用既有基线 `3b7c034ee9afcaad4e9d94f345e9b6b6184cd532b20d55e3a34271b51b47e347`，未声称本轮重新计算了整个媒体哈希。两次运行分别使用唯一目录的合成 SQLite、APPDATA、LOCALAPPDATA、TEMP/TMP、WebView、请求与日志；不访问真实业务数据库、不执行生产 migration 0009。

## 第一次：真实窗口电影画面，未完成字幕对照

命令（仓库根目录）：

```text
node --experimental-strip-types --experimental-sqlite .rc-runtime/p1-final-visual-20261031.mjs D:/MyCinema/player-p1/out/recovery-reviewed-20261031/debug/lumora-player-p1-tauri.exe hdr
```

证据：`evidence/local/final-visual-hdr-SUXkJR/`，result 状态 BLOCKED，驱动退出码 0，GUI 退出码 0。退出码 0 仅表示结果保存及收尾完成，不代表视觉验收通过。

- 真实截图：`subtitle-sid-1.png`，SHA-256 `0cc8d892e68e37b75a9c1dc624817b6c66437b6800ae69505ce4b5e3197c7acb`。
- 目标 PID `37908`，主窗口 HWND `7931302`，标题 `Lumora Player P1`，窗口类 `Tauri Window`。截图前后前台身份门槛均通过。native mpv HWND `9308710`，PID `36860`，与本次 helper 的父 PID、Python 映像路径及媒体参数一致；截图时通过现有 3×3 遮挡检查。
- 媒体时间前后均 `600.000` 秒，暂停；UI subtitle=`1`，引擎 sid=`1`，selected subtitle IDs=`[1]`；上下文 work_id=`101`、media_file_id=`202`、episode_id=null，session=`0cf2d952-3bcb-4ceb-936c-e41934efa950`。
- 已用图像查看工具实际审阅：画面是电影车厢内人物，**没有可见字幕**。只确认这张图片是已核实播放器的视频画面，不能证明字幕显示或字幕切换正确。
- 切换 sid=2 后，UI 和引擎状态已更新，但截图时前台变为 PID `34280`，采集器返回 `TARGET_NOT_FOREGROUND:34280`；未生成 sid=2 截图。只读 CIM 查询确认该 PID 为 WorkBuddy.exe；不推断其取得前台的原因，也未关闭或操作该程序。
- 因安全门槛拒绝，该轮停止；未执行关闭字幕截图、故障注入或恢复截图。失败和有效但不足以验收的首张图均保留。

## 第二次：选定候选字幕时间，等待手动前台超时

600 秒没有可见字幕后，只读使用现有真实 FFprobe 文件查询同一媒体的 590–615 秒字幕包。stream 4 在 602.000 秒存在 9029 字节包、603.250 秒存在 30 字节包；stream 5 在 602.292 秒存在 22135 字节包、603.292 秒存在下一包。选 `602.7` 秒作为英文/中文字幕共同候选点。**包存在不能替代实际字幕画面验收。** 命令及观察子集保存在 `cue-selection.json`。

PATH 下的 WinGet ffprobe 链接为 0 字节，执行失败；未修改链接或安装环境。随后使用已有安装目录的实际 `ffmpeg-9.0.2-full_build/bin/ffprobe.exe`，只读探测退出码 0。

```text
node --experimental-strip-types --experimental-sqlite .rc-runtime/p1-final-visual-20261031-r2.mjs D:/MyCinema/player-p1/out/recovery-reviewed-20261031/debug/lumora-player-p1-tauri.exe hdr
```

证据：`evidence/local/final-visual-confirmed-cue-hdr-RNP45i/`。run ID `c4c42884-73e7-42aa-85c1-83ed4701536c`；result=BLOCKED，驱动/GUI 退出码均 0。

- 目标 PID `21864`，创建时间 `2026-10-31T13:29:06.3652195Z`；主窗口 HWND `15797288`，标题/类/映像路径/哈希符合要求。
- `2026-10-31T13:29:07.9645577Z`，一次普通 `SetForegroundWindow` 返回 false，前台保持 PID `35164`、HWND `723922`。
- 已明确提示用户用 Alt+Tab 切换并保持窗口无遮挡。自 `13:29:08.016Z` 起暂停等待 5 分钟，只进行被动身份检查，没有重复强制激活。
- 保存 87 次被动检查，最后一次 `13:34:08.9472112Z`，目标仍不在前台。没有检测到满足条件的手动切换；不推断用户是否尝试或 Windows 拒绝的具体原因。
- 超时错误 `MANUAL_FOREGROUND_NOT_AVAILABLE: no capture/playback performed`。尚未打开媒体，snapshot/check/screenshot 均为空，未执行故障注入。GUI 正常关闭，未用强制进程清理。

## 证据类别与保留状态

- **代码测试：** 复用报告27的历史 PASS，本轮未重跑 Node/Python/Rust 全量测试；两个临时驱动的 `node --check` 退出码 0，只是语法检查。
- **真实 GUI 状态：** 报告27的 sid/aid/无字幕/正常停止成果不变；本轮只把实际采集到的状态作为首张图片的上下文，不扩张验收结论。
- **可控故障注入：** 报告27的历史 PASS 保留，本轮未重做。
- **真实视觉：** 本轮只有一张合格归属的电影截图，没有合格三图字幕对照或恢复后截图。
- **未验证：** 自发崩溃仍 NOT VERIFIED；音频仍 BLOCKED / NOT VERIFIED（冻结），原生可信输入状态不变。

最新索引：`evidence/manifests/p1-final-visual-20261031.json`。每轮原始 result、窗口 JSON、截图拒绝日志、host stdout/stderr、setup、request、源码哈希均保留。独立 visual-review 记录说明首张图片的有效范围，不覆盖原始 result。

## 工作区与后续

两轮 result 均记录 Git status 前后相同。分支仍 `feature/lumora-tv-mode`、HEAD `7a0e0f58527986e3c9146bf8561b8032e3ede738`。staged 仍为 `.gitignore` 和 `docs/adr/ADR-0035-lumora-cloud-boundaries.md`；不 reset/clean/stash、不暂存/提交、不覆盖旧二进制/旧证据。收尾进程查询没有 P1/mpv/PotPlayer 或此隔离 helper 残留，未按名称结束进程。

仅新增临时验收驱动、独立证据、报告及索引，更新 PLAN/README。P0/P1 受 `.git/info/exclude:2 /*` 忽略，`.rc-runtime` 受 `.gitignore:23 /.rc-runtime/` 忽略。旧报告和 manifest 保持原文件；其中 PLAN/README 哈希为各自历史快照，本轮索引保存更新后的文档哈希。

最短下一步：在可人工操作的前台桌面中，运行保留的 r2 驱动，切到目标窗口后保持前台直至采集结束；先实际审阅 602.7 秒的三张图，再判字幕变化；只有截图门槛通过才进行既有 helper 故障注入与恢复画面采集。当前已停止，不绕过门槛、不自动反复重开。未进入 P3、未合并或发布，正式分发 NOT CLEARED。
