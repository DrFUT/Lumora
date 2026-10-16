# Lumora

*A cinema shaped by your memories.*

**面向 Windows 的本地优先个人影院与媒体库。**

Lumora 把分散在本地磁盘、WebDAV 等位置的影视资源整理成统一的个人影视库，提供影院式浏览、元数据管理、播放历史和个人专辑。打开应用，先看见故事，再管理文件。

本地媒体 · WebDAV · TMDB · PotPlayer · 播放历史 · 我的专辑

## 🎬 产品展示

![Lumora 首页：合成作品「雾海来信」与影院式 Hero](docs/public/screenshots/01-home.png)

> 在微光里，找到回家的方向。

| 媒体库 · 分类、筛选与浏览 | 影视详情 · 简介与播放入口 |
|---|---|
| ![Lumora 媒体库](docs/public/screenshots/02-library.png) | ![Lumora 影视详情](docs/public/screenshots/03-detail.png) |

| 播放历史 · 回到上次的故事 | 我的专辑 · 把喜欢的作品放在一起 |
|---|---|
| ![Lumora 播放历史](docs/public/screenshots/04-history.png) | ![Lumora 我的专辑](docs/public/screenshots/05-collections.png) |

**Portfolio Demo**：以上是当前真实界面在隔离浏览器环境中的截图；媒体名称、评分、播放记录和专辑均为合成数据，海报与背景为本地程序化原创图形。未连接私人媒体库，也未使用影视海报或网络照片。这些截图展示 UI，不代表新增的原生桌面端到端验证。[素材来源与展示边界](docs/public/screenshots/README.md)

## ✨ 项目亮点

- **Cinema-first**：多作品 Hero、背景过渡、环境灯与影院式布局，围绕浏览体验组织内容。
- **本地优先**：SQLite 保存媒体目录、播放状态和专辑，个人观影数据留在设备上。
- **统一媒体源**：本地目录与 WebDAV 共用扫描、匹配和媒体管理流程。
- **从文件到作品**：发现媒体文件、关联 TMDB 元数据，按电影、剧集、纪录片等分类浏览。
- **完整播放链路**：Rust 联动用户安装的 PotPlayer，管理继续观看、进度和完成状态。
- **分层工程**：界面、IPC、应用服务、数据访问与扫描模块各有明确边界。
- **可核验的验证记录**：隔离数据库测试、WebDAV Range 网关测试、浏览器回归和 Windows 构建验证。

## 🧩 核心功能

| 功能 | 当前实现 |
|---|---|
| 影院首页 | 多作品 Hero、自定义轮播、动态背景、环境灯与观影设置 |
| 媒体库 | 本地目录 / WebDAV 配置、媒体扫描、持久化扫描任务、分类与筛选 |
| 元数据 | TMDB 搜索、匹配、详情展示；需自行配置 API Key |
| 播放 | PotPlayer 联动；WebDAV 媒体通过本机 HTTP Range 网关交给播放器 |
| 观影记录 | 播放历史、播放位置、剧集进度、完成状态和继续观看 |
| 我的专辑 | 创建、搜索、重命名、添加 / 移出作品、封面设置与删除 |
| Jarvis 推荐栏 | 根据类型偏好、观看进度和专辑进行**本地规则评分**，不调用 AI 模型 |

兼容的 OpenList 服务可通过 WebDAV 接入；当前没有专用账号登录集成。媒体文件、服务配置与凭据由使用者自行提供，仓库不附带真实媒体库或数据库。

## 🏗️ 技术架构

```mermaid
flowchart TD
    UI["影院 UI · HTML / CSS / JavaScript"] --> Bridge["JavaScript IPC Bridge"]
    Bridge --> Host["Tauri 2 / Rust 桌面宿主"]
    Host --> Service["Node.js / TypeScript IPC Services"]
    Service --> Repo["Repository"]
    Repo --> DB[("本地 SQLite")]
    Service --> Scanner["Scanner · 媒体枚举 / 匹配"]
    Scanner --> Local["本地文件系统"]
    Scanner --> DAV["WebDAV 媒体源"]
    Service --> TMDB["TMDB 元数据"]
    Host --> Player["用户安装的 PotPlayer"]
    Service --> Gateway["本机 WebDAV Range 网关"]
    Gateway --> DAV
    Player --> Gateway
```

媒体源 → Scanner 发现文件 → Service 匹配与补全元数据 → Repository 持久化 → UI 浏览 → PotPlayer 播放。SQLite 保存目录与观影数据，不存储影视视频。

Rust 负责桌面集成和播放器调度；TypeScript 服务组织业务流程；Repository 负责持久化。WebDAV 网关支持 Range 请求，避免把上游凭据放进交给播放器的 URL。[架构说明](docs/public/architecture.md)

| 目录 | 职责 |
|---|---|
| `prototype/` | 当前界面、交互、图片呈现与浏览器演示 fixture |
| `bridge/` · `src-tauri/` | IPC 桥接、Windows 宿主与播放器适配 |
| `service/` | 扫描、媒体源、元数据、专辑与播放流程 |
| `repository/` · `scanner/` | SQLite 数据访问、媒体源枚举与匹配 |
| `tests/` | 合成数据服务测试与浏览器回归 |

## 🛠️ 技术栈

| 层次 | 实际使用 |
|---|---|
| Windows 桌面 | Tauri 2、Rust 2024 edition、Microsoft WebView2 |
| 界面 | HTML、CSS、JavaScript；未使用 React / Vue / Vite |
| 应用服务 | TypeScript、Node.js 内置类型剥离与 SQLite API |
| 数据 | SQLite、Repository 模块、8 个版本化 SQL 迁移 |
| 外部集成 | WebDAV、TMDB、PotPlayer |
| 验证工具 | Node test runner、Playwright、TypeScript、Rust tests |

Node.js 同时用于桌面应用的服务进程，并非仅用于开发工具。PotPlayer 需要单独安装。

## 🧠 设计思路

- **数据与 UI 解耦**：通过 IPC 契约和展示适配层读取数据，界面不直接操作数据库。
- **媒体源抽象**：不同 Provider 枚举本地与网络媒体，复用后续扫描和匹配流程。
- **状态与事件分离**：播放位置与播放事件分别建模，区分继续观看与观影历史的语义。
- **外部进程集成**：桌面宿主调度播放器，网络播放通过网关衔接播放器与上游媒体源。
- **隔离验证与安全边界**：测试使用合成数据与独立数据库；公开发布审查凭据、个人路径和素材权利。浏览器验证与 Windows 真机 / 构建验证分别记录。

## 🧪 测试与验证

以下是首次公开发布门禁的验证记录，**不表示本次文档更新重新运行了完整测试集**：

| 范围 | 已记录结果与边界 |
|---|---|
| 核心 Node 测试 | **44/44 PASS**，包含持久化个人库与 WebDAV 网关等测试 |
| Rust 单元测试 | **12/12 PASS** |
| Windows 公开集构建 | `cargo check`、`cargo build`、`cargo build --release` PASS |
| TypeScript 检查 | PASS；当前配置覆盖 Playwright 配置与 TS 测试，不覆盖整个服务层 |
| 浏览器回归 | 57 个不同用例分两段通过；首段 45 个通过后触及总时限，其余 12 个另行通过，不能视为一次完整运行通过 |
| S5 smoke | **42 PASS / 5 FAIL**；既有快照 / 桥接假设差异，保留失败记录，未为发布降低断言 |

本次展示验证：隔离副本运行现有 UI，通过现有服务读取合成数据库并捕获 5 个页面；业务代码与测试保持不变。浏览器展示不能替代原生桌面端到端验收，构建通过也不代表安装器验证完成。

安装 Node.js 24.x、Python 3 和开发依赖后，可分别运行：

```powershell
npm ci
npx tsc --noEmit
New-Item -ItemType Directory -Force .rc-runtime | Out-Null
$testFiles = @(Get-ChildItem tests -Filter '*.test.mjs' | ForEach-Object { $_.FullName })
node --experimental-strip-types --experimental-sqlite --test --test-timeout=60000 --test-concurrency=2 $testFiles
npx playwright install chromium
npx playwright test 'tests/.*\.spec\.ts$' --workers=2 --global-timeout=300000
```

请分开执行 Node 与浏览器测试：默认 Playwright 发现规则也会匹配 `.test.mjs`。使用隔离合成数据，避免连接设备上的真实片库。

## 🚀 项目状态与本地运行

**Lumora 1.0 RC / Portfolio Project**：已实现个人媒体库、浏览与详情、播放链路、播放历史、专辑和观影设置。公开仓库提供源码展示，不附带应用安装包；公开打包仍需单独验证。部分界面与内部标识保留 `MyCinema` / `com.mycinema.app`。

| 状态 | 边界 |
|---|---|
| Implemented | 本地 / WebDAV 媒体库、扫描、TMDB、PotPlayer、个人观影记录、专辑、本地规则推荐 |
| Experimental | AI-assisted cinema 的产品方向探索；当前不是模型驱动功能 |
| Planned | DeepSeek / LLM 接入、对话式 Jarvis、场景理解和播放器内 AI 陪伴；尚未实现，参见 [ADR-0013](docs/public/adr-0013-ai-companion.md) |

当前没有 DeepSeek / OpenAI API 客户端，也没有 LLM 推理或生成式推荐。Jarvis 推荐栏属于本地规则推荐。

浏览器演示：

```powershell
python -m http.server 8765 --directory prototype
# 打开 http://127.0.0.1:8765
```

此命令提供浏览器 fixture 演示，不启动 Rust / Node IPC 后端，也不会自动重建上面的 Portfolio Demo 数据。内置远程图片引用不等于获得图片再分发权，请勿直接把演示海报用于公开宣传。

Windows 开发与构建需要 WebView2、Rust 1.90+、Tauri 2 CLI、兼容的 Node.js 运行时；首次审计使用 Node.js 24.21.0。按需设置 `LUMORA_NODE_BIN` 指向自行安装的 `node.exe`。TMDB 和外部媒体源需自行配置。

```powershell
cargo check --locked --manifest-path src-tauri/Cargo.toml
cargo build --locked --manifest-path src-tauri/Cargo.toml
cargo test --lib --locked --manifest-path src-tauri/Cargo.toml
cargo build --release --locked --manifest-path src-tauri/Cargo.toml
# 通过 Tauri CLI 启动桌面开发环境
cargo tauri dev
```

首次构建需要下载依赖；缓存齐全时可对上述 Cargo 检查 / 构建命令增加 `--offline`。源码构建与 NSIS 安装器产出是不同的验证范围。

## 📌 项目价值

Lumora 是一个贯通界面、桌面宿主、IPC 服务、本地数据库、文件系统、网络媒体源和外部播放器的桌面应用工程。它适合展开讨论的工程问题包括：

- 如何把媒体文件组织成可浏览、可匹配、可持续扫描的个人影视库？
- 如何在 JavaScript、Rust 和 TypeScript 服务之间划分职责与错误边界？
- 如何管理多版本媒体、播放状态、历史事件与用户专辑？
- 如何在 Windows 上衔接外部播放器，并隔离网络媒体凭据？
- 如何用合成数据验证持久化、网络协议和 UI，再审查可公开的发布文件集？

[公开文件清单](docs/release/public-file-manifest.md)列出经审查的源码与展示文件；应用图标的来源见[原创图标说明](docs/public/icon-design.md)。

## English

Lumora is a local-first personal cinema for Windows. It brings local and WebDAV media into a SQLite-backed library with cinematic browsing, TMDB metadata, PotPlayer playback, viewing history and personal collections. Built with Tauri, Rust, TypeScript and JavaScript. The current Jarvis rail uses deterministic local rules; no LLM integration is implemented. Screenshots show the actual UI with synthetic data and locally authored procedural artwork.

## Copyright / License

**公开展示 ≠ 开源授权。UNLICENSED / All Rights Reserved。**

Copyright © 2026 [作者姓名]. All rights reserved. The author name remains a placeholder pending confirmation.

Public availability permits source inspection subject to applicable law and the hosting platform's terms; it does not grant a general license to copy, modify, redistribute or commercially use the original project. Third-party software and content retain their own rights. See [COPYRIGHT.md](COPYRIGHT.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
