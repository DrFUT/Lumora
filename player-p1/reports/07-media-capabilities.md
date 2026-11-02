# P1 本机媒体能力验收

2026-10-26最后收口：PARTIAL。**本次实播用户确认声音可听但无电影画面，截图证实只有WebView测试文字；可见视频FAIL，字幕效果BLOCKED。** [收口报告](16-p1-final-scope-review.md)为最新结论。适用真实样本已找到并实播；不再以缺样本为阻塞原因。完整环境、大小、全文件SHA-256、测试步骤和结果见 [实测补充](15-real-remote-and-capability-evidence.md)。

环境：普通Windows 11 x64桌面，RTX5070 Laptop GPU；用户确认Windows HDR开启。原魔方小姐样本3840×1608、HEVC Main、bt.709/bt.1886；其EDR文件名不构成HDR证据。

| 能力 | 真实证据 | 结果/限制 |
|---|---|---|
| HEVC硬解 | 原4K、远程4K及本机HDR样本有Using hardware decoding (d3d11va)、D3D11设备和连续属性；HDR样本为p010 | PASS（这些本机短时运行）；不代表长期/全部GPU |
| 声音实际输出 | WASAPI和音频输出参数；双音轨1→2→1，位置继续推进 | 本次声音可听由用户确认；设备/声道/语言正确性NOT VERIFIED |
| HDR内容解码 | 流浪地球2实际3840×1608、Main10、bt.2020/PQ、DolbyVision profile8及d3d11va | 内容/引擎属性已观察；HDR实际显示NOT VERIFIED，缺目标显示输出链路/实测 |
| 字幕切换 | 流浪地球2 PGS字幕sid 2→1→2，每次ID实际改变且位置前进 | 控制观察通过；字幕实际可见、语言正确NOT VERIFIED |
| 多音轨切换 | Dog.Day.Evening与流浪地球2均aid 1→2→1，切换后继续播放 | 控制观察通过；听感/声道正确NOT VERIFIED |

[双音轨最终证据](../evidence/local/local-capabilities-20261025T065717/result.json)；[HDR多轨证据](../evidence/local/local-capabilities-20261025T064725/result.json)中hdr-multi-track行为最终项，two-audio失败另经复验。两份最终harness均正常退出且IPC/SQLite核对通过；不把harness PASS解释成媒体能力全面验收。

人工/专用测量记录需含确认者、时间、样本哈希、输出设备/显示器型号、Windows HDR状态、切换前后track id、预期与实际听感/画面。本次实际反馈已保存在 evidence/local/av-observation-20261026T050229096/human-and-image-review.json，未代填设备/显示效果。
