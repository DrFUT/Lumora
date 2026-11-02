# 依赖、许可证与分发风险

## 已知依赖

| 依赖 | 来源/用途 | 风险与动作 |
|---|---|---|
| libmpv | Windows x64 `mpv-dev` 研究包；运行时 DLL + C headers | 需要锁定构建来源、版本、SHA-256、x64 ABI 和依赖 DLL；P0 不发布 |
| mpv | 官方 Copyright 取证写明默认 GPLv2+；可用 `-Dgpl=false` 构建 LGPLv2.1+ 模式，但还要逐项核验链接库和构建文件 | 不能把“libmpv 可用”直接等同于可分发；P2 前完成合规审查、NOTICE、源码/对应源代码义务和 FFmpeg 构建核对 |
| FFmpeg/编解码器 | mpv Windows 构建链的一部分 | GPL/LGPL、专利/编解码分发和硬件厂商许可需单独清单；不在本轮做法律结论 |
| Tauri 2 / WebView2 | 当前主项目已有 | 继续遵守现有 Cargo.lock、Windows 运行时和安装包策略；libmpv 嵌入不应直接改无关功能 |
| Node WebDAV gateway | 主项目已有 `service/webdav_gateway.mjs` | 凭据不进 URL/进程参数；同源重定向和 Range 行为需真实服务验证 |

## 分发原则

P0 只保存隔离依赖和公开资料，不进入 `archive/versions`，不修改应用版本，不上传 GitHub Release。正式 Lumora 分发前必须锁定 libmpv/FFmpeg 构建、列出所有许可证文本、确认 LGPL/GPL 模式、提供对应源码或书面义务方案，并把第三方 DLL 的 SHA-256 写入构建记录。

## 当前未决风险

- mpv 包是否包含完整运行时依赖、其 ABI 与 MSVC/MinGW 交互，以及最终 NSIS 打包布局未验证。
- `-Dgpl=false` 只能作为构建开关，不能单独证明整个发行物合规；FFmpeg、字体、硬件 SDK 和 Windows codecs 需独立核验。
- HDR passthrough、硬解、Dolby/专利格式和商业分发要求不能从媒体文件扩展名或 API header 推断。

