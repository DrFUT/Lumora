# Stage 1.5.3 — 真实1.1.1数据兼容与回退

**安装器级别的存量用户升级：BLOCKED。真实正式1.1.1解包程序生成的数据副本兼容/备份恢复补充检查：21/21 PASS。两者不等价。**

## 数据来源和隔离边界

从核验SHA-256的正式1.1.1安装包重新解出payload，在本worktree独立目录启动其真实Tauri/WebView2应用。未直接构造数据库、未用当前repository写入冒充旧数据、未调用Mock IPC。

`tests/jarvis/integration-stage15-data-compatibility.mjs`通过该正式旧程序的source_create、library_create、library_scan、player_config_set和play_launch创建/扫描测试数据，真实播放640×360视频后正常退出。独立WebDAV配置无认证且指向loopback不可用端口，仅验证配置持久化，不代表远端WebDAV连通或凭据验证。没有虚假个人凭据、没有真实用户数据。UI偏好通过现有设置控件写入。

**没有运行NSIS，没有独立Windows用户/HKCU隔离。** 只是完整官方payload在当前Windows用户下使用独立appdata和WebView2 Profile的运行兼容测试。缺隔离环境的安装升级仍按1.5.2标BLOCKED。

## 最终成功证据

证据目录：`D:\MyCinema.worktrees\lumora-jarvis-integration\output\playwright\stage15-authentic-data-06\`；日志 `docs/integration-stage15-evidence/data-compatibility-06.log`。results.json记录旧/新exe SHA及21项结果，official111-database.json / rc1-database.json记录所有表、行和schema。SQLite只读检查quick_check=ok、user_version=10。

旧应用实际生成：source2行（local/WebDAV各1）、library1、work1、media_file1、play_history1、playback_state1、lumora_player_session1、lumora_player_event12；另有正式channel和FTS数据。对比涵盖数据库全部普通表的schema及所有行，不只行数或关键样本。Jarvis在1.1.1不存在，RC新建独立schema2数据库；没有声称旧Jarvis数据迁移通过。

专用根目录：`D:\MyCinema.worktrees\lumora-jarvis-integration\.integration-runtime\stage15-data-TBS90E\`。

- `official111-created`：旧应用创建的原始测试目录。
- `immutable-backup`：进程正常结束后完整复制appdata和WebView2 Profile，共220文件；backup-manifest.json记录逐文件SHA，完整核对原目录与备份一致。SQLite、配置、localStorage及缓存均包含，不是单数据库备份。
- `rc1-working-copy`：从备份单独复制，用未变更RC1运行，全部旧库内容、完整localStorage键值映射及player.json一致，环境灯3等实际UI偏好恢复，Jarvis独立初始化。
- `rollback-copy`：从原始备份再复制，启动正式1.1.1，数据库所有内容相同，设置恢复，正常退出。没有以旧程序直接打开唯一升级目录试探，也没有覆盖原始备份。

备份在RC检查和回退演练之后均再次逐文件核验不变。数据/备份全部保留在上述路径。本项证明这些测试数据可以通过备份恢复；不证明所有用户历史数据、损坏数据库、跨Windows用户DPAPI或在线WebDAV账户都兼容。

## 未覆盖

| 范围 | 状态 |
|---|---|
| 正式1.1.1真实生成库 → RC1真实程序读取 | PASS（补充检查） |
| 完整220文件备份、不可变校验、独立副本恢复旧程序 | PASS（补充检查） |
| NSIS安装的1.1.1 → RC1安装器覆盖升级 | BLOCKED：隔离Windows环境和安装身份问题 |
| 用户真实WebDAV/DPAPI凭据迁移 | NOT TESTED：未提供专用安全凭据；没有填假个人凭据 |
| 不用备份直接降级已升级目录 | NOT TESTED：只验证备份恢复路径 |
| 卸载后数据保留/再安装恢复 | BLOCKED：未运行卸载器 |

## 失败与测试实现修正记录

- data-01：harness把WebDAV username传null，正式契约要求省略或string；按既有source_validation修正测试入参，不改产品。
- data-02：harness对JSON.stringify(localStorage)字符串顺序做比较产生假失败；Storage是键值映射，改为完整对象深比较，未删除键值断言、未排除缓存或修改期望业务值。原错误及巨大JSON diff原样保留本机。
- data-03：我曾并行运行两个相同正式应用身份的验收任务，RC副本触发 `Local\com.mycinema.app.single-instance` 的AlreadyRunning退出，未产生CDP。该调度错误已纠正为串行；不把这一轮计入启动PASS或产品启动回归。
- data-04：相同真实程序、相同业务断言和独立新目录，串行完整18/18。原失败证据保留，不重写历史结果。

- data-05：强化进程退出核验时，按PID父子关系误纳入更早启动的外部进程，产生退出超时；未结束该进程。修正为同时核验父子创建时间与PID+创建时间身份，避免Windows PID复用产生假关联。data-06最终完整21/21，包含三轮全部已观察本进程及其子进程退出确认。data-04原18/18及221文件备份仍保留，最终06为独立220文件新备份。
