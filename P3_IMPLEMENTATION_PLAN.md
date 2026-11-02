# Lumora Player P3 实施方案

更新：2026-11-01。目标：Lumora 媒体库通过已有 P1 原生播放器播放，主项目权威保存业务身份、观看历史和精确进度。

## 架构与边界

保留独立 Player 进程、P1 Core、原生视频窗口和 libmpv helper。主项目 Rust `PlayerManager` 管理进程和窗口生命周期；Integration IPC v1 使用父进程拥有的 stdin/stdout 双向 JSON 通道。Service bridge 复用 P1 Core，调用主项目 repository 事务，不使用 P1 独立历史投影。

- 主项目 resolver 冻结 `work_id/work_kind/media_file_id/episode_id`；WebDAV 使用现有 Rust gateway，Player 接收实际可播放地址。
- Core 是唯一 session UUID 来源；主库记录 session 和 event 收据，用于幂等、顺序和身份校验。
- 首次真实 `playing` 产生 `started` 后写一条历史；精确进度写 `playback_state`。保持已有历史追加语义。
- 默认 `play_launch` 接入 Lumora Player；显式 `backend: "potplayer"` 保留原兼容路径。
- UI 与 Jarvis 共用 `LumoraPlayback` 业务接口；不得直接调用 libmpv、helper 或窗口句柄。
- 不复制播放器实现，不改变 P1 已完成阶段。Integration v1 保持 `from-start`；保存继续观看所需数据，本阶段不新增自动续播策略。

## 已执行阶段

- [x] P3-A：读取实际架构、P1 总结、主库事务、现有入口、工作区和本地归档约束。
- [x] P3-B：主库 migration 0010、事件事务、Service bridge、P1 外部 IPC、主 Rust 进程管理；实际详情按钮 → 真实视频 → 精确媒体身份/时间/进度 → 主库闭环通过。
- [x] P3-C：失败启动、正常/异常关闭、桥接断线、重复与并发打开、会话切换、旧事件隔离、主窗口关闭、启动中退出和所属资源释放。
- [x] P3-D：复用详情/媒体库播放入口，增加简洁播放条和状态刷新；复用已有最近观看/历史业务读取。
- [x] P3-E：业务层 `openMedia/queryState/currentContext/play/pause/seek/stop` 可用；不接 AI 模型。
- [x] P3-F 本地范围：定向回归、实际 Tauri GUI、真实视频、真实主库、WebDAV 302/Range/seek、关闭与进程释放、运行时哈希及冷启动不写缓存检查通过。
- [x] P3-F 现有服务：P3-G 已补齐 AList 3.63.0 / OpenList 4.2.5 实际服务与 Quark 云盘媒体验收，使用各自隔离服务副本进行故障注入；详见 `P3_G_ACCEPTANCE.md`。
- [ ] 面向用户发布：安装器、签名、生产更新和远端归档不属于本轮已验收范围；必须另行执行相应构建验证。

## 验收与下一步

### P3-G（2026-11-01 继续执行）

- [x] G1 环境：发现真实 AList 3.63.0 / OpenList 4.2.5；AList 现有云盘媒体 206，OpenList 隔离数据库专用测试身份/挂载副本也取得同一真实云盘视频 206。原服务/账号/配置不覆盖。
- [x] G1 GUI：两种真实服务分别由主程序详情页播放、连续播放/控制/seek，核对主库精确身份、时间、进度和 session。
- [x] G2：独立实际服务停服/恢复、真实上游测试连接断开/截断，认证/404、Player/窗口/启动中退出、快速切换、重复/乱序/旧事件、主库进度写入失败全部通过。
- [x] G3：修复 seek 后立即暂停未提交最新进度，以及 stop 双请求总预算超出外层时限；红绿回归与只读复审通过。新唯一测试构建 1.0.13 / Player 0.0.7。
- [x] G4：`P3_G_ACCEPTANCE.md` 完成，真实 GUI 62/62、定向测试 33/33、独立只读主库审计 2/2。未安装、发布、提交/推送、上传或删除。

P3-F 基线主项目 **1.0.11**、Player **0.0.5** 的本地验收保留。P3-G 最终构建主项目 **1.0.13**、Player **0.0.7**，两种真实服务 62 项、受影响定向 33 项与独立主库 2 项均通过。证据、修改清单、版本哈希及复现方法见 `P3_PROGRESS.md` / `P3_G_ACCEPTANCE.md`。

下一步可进入独立安装布局、安装/卸载、签名和生产更新验收，需下一阶段授权；本轮不执行。OpenList 兼容性通过使用专用隔离账号/有效云盘挂载，不表示原用户失效登录或全部存储驱动已恢复。

## 工作区与构建约束

原工作区已有大量变更，按现状增量实现；修改前基线保存在 `.rc-runtime/p3-integration/baseline`。保留原 staged/unstaged/untracked 工作；不提交、推送、reset、clean、checkout、stash 或删除旧产物。恢复被写入工具转换的原文件换行格式，保持语义不变。仅对本次主项目源码、测试和记录增加精确 Git 可见例外；私有 P0/P1 排除策略不扩大。

源配置主项目 `1.0.0`、P1 `0.0.1` 保持既有生产身份；实际测试构建使用唯一版本 overlay。后续主构建从 **1.0.14** 递增，须再次核对全部版本记录；Player 构建 hook 自动预留下一个未用补丁版本。既有 `archive/versions/README.md` 策略为 **LOCAL ONLY**，远端目标未配置，不上传、不远端核验、不清理。

## 正式发布阶段追加（2026-11-01）

用户指定 Lumora **1.1.0**、内部 Player **0.0.7**，明确授权安装验收和 GitHub 发布，替代上述历史“下一版 1.0.14 / 不发布”约束。本轮采用独立发布源码树，以稳定 1.0.6 合入必要播放器能力，原开发工作区不做清理或回退。生产组件 hook 固定版本与 release profile，预构建需核对版本/hash；不复用 1.0.13 测试 EXE。

- [x] 1.1.0 / 0.0.7 优化候选构建、116 项代码/前端回归（Rust 另 26 ignored）。
- [x] 真实 NSIS 文件级全新安装/1.0.6 升级/卸载、随包运行时与用户数据保护：17 PASS。
- [ ] 独立 Windows 环境的 GUI 首启、真实本地/AList/OpenList、历史库升级、Player 生命周期：环境 BLOCKED。
- [ ] libmpv 完整对应源码、构建脚本和链接依赖许可证分发材料：BLOCKED。
- [ ] 以上门槛通过后：正式 commit/tag/push/Release、独立下载校验，再逐项清理可替代旧产物。

详见 `RELEASE_1.1.0_PROGRESS.md`；目前未发布、未清理，原稳定回滚版本和 P1/P3 证据均保留。
