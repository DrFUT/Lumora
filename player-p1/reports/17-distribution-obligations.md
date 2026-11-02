# P1 收口：依赖与正式分发义务

日期：2026-10-26。结论：**NOT CLEARED**。本文件是待关闭义务清单，不是批准正式分发。没有生成发布包、下载新运行时、上传归档或更改版本。

## 已取得的来源和材料

- libmpv：shinchiro 的 Windows x64 研究包 [20261021 原压缩包](https://github.com/shinchiro/mpv-winbuild-cmake/releases/download/20261021/mpv-dev-x86_64-20261021-git-e471496c56.7z)。包 SHA-256 `efc719eff3dc5954b4a5efc800632808bcec01cc9034940dd14e5eb7fe9ea633`；DLL SHA-256 `04e4d27dc385dc18ddd93fbe69c75e635b864f3c6ec53a9122df54c2f7842f4a`，121108480 bytes；版本 `mpv v0.41.0-1227-ge471496c5`，FFmpeg `N-127893-g9a861e968`。见 [二进制清单](../evidence/manifests/dependency-inventory-20261025.json)。现有包没有随附足够的许可/源码材料。
- 已下载运行版本所指提交的 [mpv Copyright](../evidence/local/license-reference-retry-20261026/mpv-Copyright.txt)、[FFmpeg LICENSE.md](../evidence/local/license-reference-retry-20261026/ffmpeg-LICENSE.txt)，URL、哈希、取证时间见 [重试结果](../evidence/local/license-reference-retry-20261026/result.json)。短提交号来自运行时，仍需核对完整提交、构建仓库修订、补丁和实际链接物。GPL/LGPL全文的额外下载本次仍超时/连接失败，[失败记录](../evidence/local/license-texts-20261026/result.json)保留；Copyright/LICENCE说明和完整许可正文是不同材料，不能混称已齐全。
- [许可参考清单](../evidence/local/license-review-20261026T050653/result.json) 保存官方 FFmpeg legal、Microsoft WebView2/VC Runtime 分发说明，以及本机 Tauri/Wry/Tao 可获得的许可证文本。初次 GitHub 超时记录保留；上述 Copyright/LICENSE 重试成功不抹去原失败。
- Cargo.lock 有418项锁定记录；285项有本机缓存元数据，133项未找到缓存（包含本地P1包及非当前目标记录，不能解释成133个实际产品依赖都缺许可证）。锁文件含跨平台、构建和测试包，不能说418项都进入 Windows 发布物，也不能说133项均为实际分发缺项。必须按最终 Windows 目标/feature graph 过滤后审查。
- PE静态表：47个直接import，0个delay import；实际helper正常远程运行曾观察94个模块。静态表不含静态链接库/全部LoadLibrary，单次模块快照也不是全量SBOM。

## 逐项义务与缺口

| 组件/来源 | 已知许可依据 | 正式分发所需材料/动作 | 当前缺口和状态 |
|---|---|---|---|
| mpv/libmpv，实际DLL | 对应Copyright明确默认GPLv2+；排除GPL-only文件时可构建LGPLv2.1+，`-Dgpl=false`本身不授予许可；链接库仍可能改变整体许可 | 确认实际许可模式；保存完整许可证、逐文件版权/例外、构建配置/补丁、实际对应源码、可复现依赖配方；审核与Lumora链接/组合的许可兼容性 | **BLOCKED**：不能把libmpv名称或FFI/独立进程当作LGPL或规避义务的证明 |
| FFmpeg `9a861e968` | LICENSE.md：通常LGPL2.1+；enable-gpl/version3和外链库影响GPL/LGPL版本；enable-nonfree构建不可据通用开源条款再分发 | 查实际完整configure、license输出和所有外链库；对应源码/补丁/配置；保留文件级许可、适用IJG等署名；排除不允许再分发组合 | **BLOCKED**：当前只有版本/上游许可说明，未取得实际FFmpeg构建模式和完整链接链 |
| 可能静态链接的解码/字幕/渲染/脚本库 | mpv配置显示rubberband、dvdnav、lcms2、lua、javascript、libarchive、libbluray、SDL等功能开关；不等同于完整链接和版本清单 | 从实际构建manifest/链接记录锁定版本、来源、hash、SPDX、修改与许可证文本；逐项审查相容性及商业授权（如适用） | **BLOCKED**：例如rubberband等有copyleft影响，不能以DLL import里没有它们而排除义务；此处不武断断言全部已链接 |
| Tauri2.12.0、Wry0.57.0、tauri-runtime-wry2.12.0 | 缓存Cargo.toml为Apache-2.0 OR MIT；相应文本已保存 | 为所选许可保留正文/版权；Apache分支保留适用NOTICE、修改声明和相应通知；完整审查目标依赖与许可证兼容 | PARTIAL：文本存在；未形成最终目标依赖NOTICE包 |
| Tao0.37.1 | 缓存声明Apache-2.0，LICENSE已保存 | Apache许可正文、适用NOTICE、版权与修改说明 | PARTIAL：不能因上层选择MIT省略Tao自身义务 |
| webview2-com0.39.1、sys0.39.1、macros0.8.1 | 缓存元数据声明MIT | 找到对应源仓库许可正文与版权，纳入实际分发组件清单 | PARTIAL：本机缓存顶层未见可复制的LICENSE，已明确记录；元数据不是许可证正文 |
| Microsoft WebView2 Runtime/Loader | 官方分发说明已保存；Runtime和Loader按对应Microsoft条款处理 | 确认Evergreen bootstrapper/安装前置条件或Fixed Version策略、SDK/Loader条款、支持版本和更新机制；按所选方式保留相关通知 | OPEN：不是MIT组件；最终重分发方式/适用条款未定。P1已安装Runtime不是发布许可证明 |
| Windows系统DLL/UCRT/VC Runtime | import与模块有来源路径；Microsoft官方VC分发说明已保存 | 区分OS自带与可再分发运行时；若需要VC Redistributable，采用获准的安装方式和条款；不得从System32逐个复制打包 | OPEN：最终干净机前置条件和runtime依赖集未定 |
| Vulkan loader/GPU驱动 | import含vulkan-1.dll；运行实际用D3D11/NVIDIA驱动 | 确认loader版本/来源/许可；驱动作为设备前置条件或采用厂商许可方式；核对所需架构/版本 | OPEN：不能把显卡驱动文件随意纳入播放器包 |
| Node/Python（隔离harness用） | Node通常MIT含第三方通知，Python为PSF许可体系；实际DLL模块快照有Python3.14和VC运行时 | 明确正式Engine Adapter是否保留这些runtime；如随产品分发，锁定官方安装/二进制来源、hash、全部许可证/第三方NOTICE和模块依赖；若仅实验工具，则从正式物料中排除并说明 | OPEN：当前未选择最终运行布局；不将实验机器/LibreOffice所带解释器当作可复制发布物 |
| 编解码/专利/HDR/Dolby相关能力 | 功能/格式测试不是权利授权 | 由交付主体按实际地域、用途和所选组件确认适用授权；无授权能力不宣称正式支持 | OPEN：没有因HEVC/d3d11va成功而宣布取得相关权利 |

## 对应源码与NOTICE关闭标准

1. 为实际每个分发二进制建立“SHA-256→来源URL/完整提交→构建配方/工具链/选项/补丁→许可证→源码包”的映射。上游首页或可移动master链接不能代替对应源码；运行时短版本字符串也不够。
2. 若采用GPL路线，落实所选GPL版本的完整对应源码、修改和构建所需脚本、版权/许可及适用源码交付方式；同时关闭与Lumora组合/链接的许可兼容问题。若采用LGPL路线，须证明全部实际组合满足许可、提供相应库源码/修改，并按具体版本和链接方式落实替换/重新链接及为调试修改而逆向的权利。不能用“外部进程”或“DLL动态加载”自动判定无义务。
3. 对FFmpeg逐项核对其外链库与构建选项，不含未经允许的nonfree组合；版本3义务及额外署名按实际构建确定。其[官方legal说明](https://www.ffmpeg.org/legal.html)是审查参考，不替代精确许可证全文与发行物审核。
4. 生成实际 `THIRD-PARTY-NOTICES`/许可证目录，覆盖版权、所选许可证、Apache适用NOTICE、BSD/ISC/MIT等原文及额外署名；NOTICE不替代源码/重新链接义务。当前仅整理材料，**没有制作或批准最终NOTICE发行包**。
5. 明确源码随附/可下载/适用书面要约等方式，按所选许可核验具体条件和保留期限；产品EULA不得与依赖授予的权利冲突。验证源码和二进制确实对应，并能从规定位置获取。此步骤不是当前授权的上传发布任务。
6. 对最终Windows构建作干净机依赖核验、目标SBOM、文件hash及许可审阅签核。分发对象（内部/外部）和交付方式都应记录；私人影院或内部测试定位不能替代逐项许可判断。

上述六项未完成，**NOT CLEARED保持不变**。本轮仅只读收集材料，没有替换DLL、改编译选项、试图“切LGPL”、生成正式包或向外上传。
