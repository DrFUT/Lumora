# Stage 1.5.0 — 环境与交付基线

2026-11-17。起点 HEAD `21b81b39db6dcdd95abb67e091327e553eb207ce`，分支 `integration/lumora-jarvis-v1.1.1`，起始工作区干净。仅在 `D:\MyCinema.worktrees\lumora-jarvis-integration` 工作。已重读 Stage 1.4 最终、构建和真实验收报告。应用 RC1 构建输入仍为 `13f8d01930c1beb72e56510ca69d542127a2c6de`，验收脚本与报告更新不等于重新构建应用。

## 包与环境

- RC1 完整644文件，清单643项逐文件大小/SHA-256匹配，自身清单另计。Stage 1.2完整641文件。新保护快照 `integration-stage15-evidence/protection-before.json`；不覆盖包内清单。
- RC1 exe：`71be06e8eb6b3df626a46d31efa7778cbdb678e9dc265698f5a88e73f6c6402c`；NSIS：`0bca00e56751832b59ff9c4c00887c26277543c927d5d34c0739f4d18f549a51`。
- Stage 1.2 exe：`0d153c944b4b7ba3696debb0d83f4e56b1dabfc88c62bb8913a4802c45d006e6`。
- Windows build26100.4652、24H2；注册表 ProductName 返回旧品牌文本 `Windows 10 Home China`，不单凭该字符串判断操作系统代际。WebView2 Evergreen `157.0.4341.46`。
- 当前进程非管理员；WindowsSandbox.exe、vmcompute/vmms及常见VM命令均不可用。没有确认可用的隔离Windows用户/虚拟机；没有运行安装器、创建账户或启用系统组件。
- 安装器NSIS currentUser、x64、缺WebView2时downloadBootstrapper。该机制静态存在不代表已在缺运行时的干净Windows验收。

## 正式1.1.1来源

正式发布记录 `archive/versions/1.1.1/README.md` 对应私有 `DrFUT/Lumora`、v1.1.1、commit `76f5b5d8f2fdb2255f8d054005919cd22dc1107f`。

本机可信保留包：`D:\MyCinema\.worktrees\lumora-release-candidate\.release-dev\release-public\MyCinema_1.1.1_x64-setup.exe`；40576336字节，实测SHA-256 `232d63a1e716118cb245c2e8af58af10e4c582c142f1e2916d60ab876abaf8c4`，与发布记录一致。只读原文件，用Bandizip解出到本集成worktree新目录 `output/acceptance-stage15/official111-extracted`，未执行安装器。解出应用exe SHA-256 `cfad4ac56b43b30bd5dd10de940c35848b760f68e373748b4f9c85f6063c9826`。解包不等于安装。

## 数据路径与契约

`src-tauri/src/lib.rs:1785` 以Tauri app_data_dir为根；未覆盖时对应当前用户Roaming AppData下 `com.mycinema.app`。正式支持绝对 `LUMORA_APP_DATA_DIR` 作为专用验收数据根，和Windows用户/HKCU隔离不是一回事。

- `<base>/Lumora/database/lumora.db`：媒体库、source/library、历史、播放状态/receipt；schema user_version=10。`repository/db.ts`与全部10份既有SQL迁移相对v1.1.1无差异。
- `<base>/Lumora/config/player.json`：播放器设置；同目录source-secrets为WebDAV/TMDB当前Windows用户DPAPI密文，路径由 `service/source_secret_store.ts:40` 决定。
- `<base>/Lumora/cache`、`logs`：缓存和日志。UI偏好、用户消息及部分封面缓存另存WebView2 localStorage，备份不能只复制SQLite。
- `<base>/Lumora/jarvis/jarvis.db`，独立schema2；credentials为当前用户DPAPI密文。`src-tauri/src/jarvis/mod.rs:63`、store.rs及credentials.rs为依据。正式1.1.1无Jarvis，RC初始化新库，不能声称迁移了不存在的旧Jarvis数据。
- 本阶段专用WebView2 Profile也在隔离测试目录，备份涵盖appdata和WebView2 Profile；不读取真实用户密钥，不填假个人凭据。

## 安装脚本的重要发现

渲染后的两个NSIS脚本对比见 `integration-stage15-evidence/package-audit-v2.json`。RC1虽保留BUNDLEID，却把PRODUCTNAME由MyCinema改为Lumora，旧安装识别、目录恢复、快捷方式、卸载键都依赖PRODUCTNAME。不存在MyCinema兼容查找。详见1.5.2；这是本阶段发现的实际静态安装契约缺陷，不沿用Stage1.4对身份兼容性的推定。

卸载模板仅针对安装器自有文件和目录，没有删除独立AppData的指令；但versions/.staging等递归删除意味着用户不能将自存文件放到这些安装器自有路径后期待保留。未在真实用户上验证，也不改变卸载政策。

原始证据：windows-environment.json、official111-source.json、package-audit-v2.json、signing-audit.json、保护快照均位于 `docs/integration-stage15-evidence`。所有历史验收仍按历史引用。
