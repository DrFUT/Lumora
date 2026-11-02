# 真实 WebDAV/OpenList 验收矩阵

2026-10-26：PARTIAL。已解除鉴权和媒体阻塞；实际环境为 AList v3.63.0，http://127.0.0.1:5244/dav/，source/library=4/4，work/media=8/13。安全配置字段及 DPAPI/ACL 规则见 [REMOTE-SETUP](../config/REMOTE-SETUP.md)。真实目录发现、媒体路径和 ID 已确认，不再缺 endpoint 或样本。

| 场景 | 实际验收与结果 | 状态/边界 |
|---|---|---|
| 身份/鉴权 | public settings、OPTIONS、PROPFIND；无凭据401，安全文件鉴权207，媒体206 | PASS（实际 AList） |
| 开始/中部/末尾 Range | 3 次65536字节，206和Content-Range/总长度精确匹配 | PASS |
| 4K 播放 | 真实前端open→Rust→引擎→Core/EventBridge→SQLite，3840×1608、位置前进 | PASS |
| 远距离 seek | 固定13%/51%/89%，restart、落点误差<3s、再前进>0.5s、实际上游206 | PASS（固定落点）；随机重复压力未验收 |
| 断流 | started后切断单测试传输，再seek；截断EOF转error，无伪ended | PASS（该故障方式）；不是停止服务器/整机断网 |
| 恢复 | 恢复传输，显式新session重开同库；2条历史、143收据，重放无增量 | PASS；自动同会话恢复NOT VERIFIED |
| 客户端凭据无效 | 运行中切换本测试为无效凭据，实际401→error | PASS；业务错误仍泛化为ENGINE_PLAYBACK_FAILED |
| 服务端权限吊销/到期 | 没有改变admin或服务器权限 | BLOCKED / NOT VERIFIED；缺可安全失效的专用身份/策略 |
| 资源不存在 | 实际目标随机不存在后缀404→error，0历史 | PASS |
| 无鉴权首开/403/服务端停机/不支持Range/长期停顿 | 未在目标环境逐项执行 | NOT VERIFIED |

[完整步骤/实际值/失败说明](15-real-remote-and-capability-evidence.md)、[最终控制与HTTP证据](../evidence/local/remote-acceptance-2026-10-25T06-41-57-780Z/result.json)、[全部结果与哈希](../evidence/manifests/p1-targeted-20261026.json)。

实验传输只转发固定真实 AList 资源，媒体/Range 均来自真实服务；断流只作用于本测试连接。它没有替换服务器，没有用模拟状态码或本地文件 Range 冒充真实请求。密码/令牌仅从本机安全配置进入内存，不写入上述证据。
