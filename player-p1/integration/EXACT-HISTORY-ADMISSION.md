# 精确历史接线准入草案（未实现、未接生产）

2026-10-28。P1仍PARTIAL。本文只描述后续可审阅契约，不更改Lumora IPC/迁移/数据库，不构成P3授权。

## 当前生产行为与证据

`production-history-audit.mjs` 调用未修改的 `service/ipc_host.ts:handle`，数据库明确传入新建的player-p1/evidence/local目录。它经过实际production Service、getPlaybackFile、recordPlaySession；没有启动主App或生产Tauri。

实际复现：请求context的work101/media202（非主），旧LumoraHistoryPort只发送workId=movie:101、episodeId=null、posSec=0、durSec=null；Service重新选择主文件10202，以接收时当前秒写started_at。再次独立Node进程重放同event/session后，历史追加为两行，play_count=2；在Service层额外传media_file_id/played_at/event_id/session_id也不改变该选择或持久去重行为。写入触发器失败返回internal，state/history/play_count同事务回滚。实测见 `evidence/local/production-history-audit-2026-10-28T04-16-26-890Z/result.json`。

旧history.integration.test只有单一主文件、同一秒和同一内存port去重；它的PASS不足以证明非主媒体/原始时间/跨进程幂等，本文明确限制该旧证据范围。

| 业务项 | 来源和当前行为 | 准入要求 |
|---|---|---|
| work_id | PlayerOpenRequest.context；旧port转换为kind:id；Service校验kind/id并查work | 必须与可信媒体解析结果的work一致；不允许仅凭AI/UI传入任意ID |
| media_file_id | P1 context；生产旧IPC不接收，getPlaybackFile重新选主文件或集文件 | 在打开请求时绑定已选文件，记录时使用同一个ID；版本切换不得把事件改记到新primary |
| played_at | Core收到playing时生成epoch秒；旧port不发送，Service改用接收时刻 | 保存started事件原秒值；接收时间作为技术审计字段，不覆盖业务时间；约定可接受时钟偏差，不能静默改时 |
| session/event | P1收据SQLite有持久约束；旧port仅进程内Set；生产命令无对应字段 | event_id持久幂等；同session started对相同三字段不重复写，三字段冲突返回明确拒绝 |
| episode | context可选；生产getPlaybackFile校验episode/work归属并且指定集不回退 | 必须验证选中的media、episode和work一致；P1精确投影尚缺完整series/episode夹具 |
| URI/context | P1隔离fixture的媒体URI hash绑定；不是production catalog权威解析 | 可信Integration Adapter在解析阶段绑定context与PlayableLocation。URI不得含密码/token；receipt不存敏感地址。不能以P1的source901夹具替代真实catalog鉴权 |
| 事务/失败 | 生产单次state/history/count原子；journal和通知在事务外 | receipt和正式历史需同事务或有明确可恢复幂等协议；失败不回成功。对commit后journal/通知失败明确重放策略，不宣称跨系统exactly-once |

## 候选契约

建议新增有独立名称/版本的 `recordStarted` Integration Port；是否成为新的Lumora命令由用户在未来P3审阅决定。**不在旧playback_update中悄悄塞入额外字段**。

请求沿用P1 v1 started事件信封：schemaVersion、event_id、session_id、sequence、occurred_at、context（work_id/work_kind/media_file_id/episode_id）、type=started、payload.played_at。所有UUID/版本/整型时间在边界校验；受信调用源限定为Integration Adapter，AI只能通过Player Core的受控命令接口触发播放。

响应草案：schemaVersion、event_id、session_id、status（accepted/duplicate）、history_saved、正式history引用（如允许）。重复event_id必须比较原内容摘要，相同才duplicate；异内容为EVENT_CONFLICT。同session重复started的相同三字段合并，冲突为SESSION_HISTORY_CONFLICT。媒体不存在/映射冲突拒绝，不重新选primary。不支持的schemaVersion拒绝，而非猜测向后兼容。

业务正式一期持久字段仅work_id/media_file_id/played_at（在现有play_history对应started_at）；session/event/hash/接收时间是技术幂等元数据，不引入续播进度。`progress`继续仅实时事件，不写自动恢复位置。

## 仍需决策和隔离验收

- 当前production“最近观看/work_continue”部分依赖playback_state.last_played_at，history-only投影未验证其业务呈现。需单独决定如何同步最近观看，不能暗中写posSec=1或声称有续播能力。
- 生产Tauri目前签名无精确media/time参数，真实App授权、DB路径/事务所有权、并发/进程重启收据持久化仍未接线。
- 精确投影schema/技术receipt的正式迁移位置、历史旧版兼容、数据库锁超时/缺失/迁移失败、series/episode、删除或重新归属文件的策略仍未验收。
- 最低接线前测试：非主文件及primary切换、固定过去played_at、同event跨进程重复/异内容冲突、同session新event相同/冲突、不同session同媒体、episode归属错误、事务失败回滚、commit后通知失败重放；全部使用隔离schema与生产Service/Tauri适配测试，不触生产库。

结论：字段差距已通过真实Service路径实测。**生产精确历史仍BLOCKED；契约草案不是已实现功能。**
