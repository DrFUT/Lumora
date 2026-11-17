# Stage 1.4.0 发布基线核验

日期：2026-11-17（Asia/Shanghai）。HEAD `3125c59d977b19d2cabf4939b08890399f7441ad`，分支 `integration/lumora-jarvis-v1.1.1`，开始时 tracked/untracked 工作区干净。原主仓库与原Jarvis的HEAD、状态和源码指纹存于 `integration-stage14-evidence/protection-before.json`，本阶段不写这两个工作区。

Stage1.2完整包641文件，exe SHA256 `0d153c944b4b7ba3696debb0d83f4e56b1dabfc88c62bb8913a4802c45d006e6`，逐文件SHA已快照，包含资源而不只exe。

## 当前配置

Cargo/package.json/tauri版本均1.1.2。Tauri2.12，产品名Lumora Jarvis Integration，identifier com.lumora.jarvis.integration，NSIS自定义版本化安装模板，beforeBuild复制原生JS/Cinema/Jarvis资产。当前配置仍为开发集成身份；只有候选构建步骤才使用独立RC overlay指定Lumora身份与名称，不改历史包。应用同进程libmpv、Node服务及正式IPC保留。资源包括service/repository/scanner/runtime/migrations/mpv DLL/licenses。

更新器公钥是原正式公共验证密钥；endpoint是example.com占位。没有读取任何私钥；当前配置没有Windows certificateThumbprint/signCommand，候选需明确Unsigned。旧NSIS模板依赖lumora-launcher同目录输入和版本化payload，候选打包必须连同launcher核验。不上传任何内容（用户明确禁止发布），不创建tag；archive/versions/README.md只作历史归档边界依据。

## 历史证据复核（不是本轮重新执行）

| 历史结果 | 原始证据与限制 |
|---|---|
| Assistant/Companion38/38 | integration-evidence/assistant-native-results.json，38条PASS；本地SSE夹具，不是真实外部模型 |
| Player33/33 | integration-evidence/portable-player-results.json，33条PASS，同进程mpv，历史及Cinema |
| WebView2启动30/30 | integration-stage13-evidence/startup-runs.json；实际max17.4秒；仅证明该构建该机器未复现，不能证明根因 |
| 连续1800005ms/60样本/0错误 | output/playwright/player-1794823720149/results.json，34条检查含额外稳定性项；没有伪装成新轮次 |
| Rust92/26ignored | integration-stage12-evidence/rust.log；另有显式无害夹具26通过，不将默认ignored算PASS |
| Node93/93，Cloud41/41 | integration-stage12-evidence/node.log、cloud.log |
| Desktop串行61/62 | integration-stage13-desktop-serial.log；唯一失败是旧history DTO，原断言保留备份 |

更正历史推断：Stage1.2的61/62原始日志唯一失败实际停在booting；只有后续成功启动的定向重复才触发history断言。Stage1.3串并行差异只是相关性，缺少具体调用链，不能直接声称已经定位并发资源根因。本轮重采集脚本/网络/状态时间线后再判断。
