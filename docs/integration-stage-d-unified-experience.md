# Stage D — 统一应用与窗口生命周期

开发候选版本 1.1.2，独立应用标识 com.lumora.jarvis.integration，避免覆盖正式配置/单实例锁。保留发布 updater/启动器/原生运行时配置，不生成安装包、不上传。应用主窗口默认打开 Lumora，Assistant 按 Companion 入口唤起。

统一前端构建 tools/integration-frontend.mjs 将正式 prototype 全部资源（包括 Cinema UI V2）及 Jarvis 放入 .integration-dist；只对生成的 index 注入模块，不改原 index。输出含 SHA-256 资产清单。资产测试已先 RED 再 GREEN，验证幂等、Cinema 保留、原文件不变。

导航从原 Jarvis 提取两个文件的严格上下文增量，保留 v1.1.1 搜索、剧照和其余桌面功能。LumoraNavigation 提供只读应用状态、订阅和带截止/取消校验的导航。

Jarvis 同进程 Core 管理会话、任务、Provider 与三形态；不启动 Jarvis.exe。默认关闭主窗：取消 Jarvis 请求，再走原正式 PlayerManager/扫描调度/网关/原生窗口清理顺序。Assistant 关闭只隐藏；Companion 关闭转 Hidden。保留用户显式开启的后台伴侣选项；显式“退出应用”跳过后台保留并请求主窗按正式链路退出。数据遵守统一 LUMORA_APP_DATA_DIR 隔离策略。

Rust 92 PASS /26 ignored；Node 93 PASS /0 FAIL。统一资源测试 PASS。真实窗口/流切换/重启/播放验收见 E，当前 NOT TESTED。
