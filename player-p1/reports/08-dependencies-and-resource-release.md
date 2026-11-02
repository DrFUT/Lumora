# P1 依赖、许可证和资源释放

## libmpv 依赖记录

| 项目 | 记录 |
|---|---|
| DLL | `player-p0/deps/mpv-dev/libmpv-2.dll` |
| 来源 | `mpv-dev-x86_64-20261021-git-e471496c56.7z`，隔离 P0 依赖；未进入 Lumora 发布物 |
| DLL 大小 | 121,108,480 bytes |
| DLL SHA-256 | `04E4D27DC385DC18DDD93FBE69C75E635B864F3C6EC53A9122DF54C2F7842F4A` |
| 下载包 SHA-256 | `EFC719EFF3DC5954B4A5EFC800632808BCEC01CC9034940DD14E5EB7FE9EA633` |
| 实际运行版本 | `mpv v0.41.0-1227-ge471496c5`；FFmpeg `N-127893-g9a861e968` |
| 运行时 | Windows x64、Tauri WebView2、mpv/FFmpeg 构建依赖和其 DLL 集合；已取得47个PE直接import与0个delay import，另有实际运行模块快照；不代表完整静态链接组件审计 |

mpv 默认构建可能是 GPLv2+；某些构建可选 LGPL 模式，但不能根据 DLL 名称推断。FFmpeg、编解码器、硬件厂商组件和专利义务需按实际构建逐项核验。正式分发前必须保存上游许可证文本、构建参数、完整 DLL 清单、对应源码/源码获取方案和 NOTICE。当前仅供隔离验证，未作可分发合规结论。

## 资源释放检查

- `mpv_embed_helper.py` 在 `finally` 调用 `mpv_terminate_destroy(ctx)`；初始化失败、`loadfile` 失败和窗口控制异常都会进入该清理路径，结果文件记录错误类型。
- Tauri harness 在 `RunEvent::Exit` 最多等待子进程2秒自然退出，再按需kill/wait；最终列明场景均记录forced=false。
- `PlayerCore.open()` 失败时现在执行一次 engine dispose、发出清洗后的 `ENGINE_OPEN_FAILED` 事件并进入 `error`；`close()` 对同一会话幂等，不重复 dispose。
- `tests/resource-release.test.mjs` 覆盖打开失败清理和重复关闭。真实 Windows 进程句柄/崩溃转储仍需在目标设备运行后补充证据。

## 未完成项

PE直接import和实际运行模块已补齐，见 evidence/manifests/dependency-inventory-20261025.json 与最终 engine-result.json。完整动态加载/静态链接依赖、许可证审查、异常终止Windows句柄快照及Rust宿主崩溃注入仍未完成。

2026-10-25 补充：实际 `mpv-configuration` 保存在最终 `engine-result.json`，含 prefer_static/libmpv 构建选项；这些参数不能证明 GPL/LGPL 分发许可。真实 helper 故障注入（退出 91）已验证桥接转 error 和退出后可读数据库，但不是 Rust 宿主崩溃。正常关闭时立即 kill 的竞态已在隔离 Rust host 修复为最多 2 秒自然退出等待，最终 5 个场景均 `forced=false`；正常/EOF helper 0，缺失媒体 helper 2，故障注入 helper 91，所有 bridge 0。详见 `reports/11-tauri-startup-and-ipc.md`。Player Core 本轮没有重构。


2026-10-26：真实远程最终5次和本机多轨最终2次均核对自然退出。DLL和压缩包哈希重算匹配，上游URL见依赖JSON；已记录vulkan-1.dll等运行要求。分发仍NOT CLEARED，详情见报告15。


最后收口：已有helper91不等于宿主强杀/断电，亦不证明所有GPU/句柄释放。完整已验范围、最小补验和三份门槛见[报告16](16-p1-final-scope-review.md)；逐组件许可证/NOTICE/对应源码义务与材料缺口见[报告17](17-distribution-obligations.md)。NOT CLEARED不变。
