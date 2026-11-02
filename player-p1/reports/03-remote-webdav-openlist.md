# P1-C 真实 WebDAV/OpenList

2026-10-26：PARTIAL。真实 AList v3.63.0 的目录鉴权、首/中/尾 Range、4K Tauri 播放、远距离 seek、测试连接断流报错、显式新会话恢复、运行中无效凭据 401 和真实资源不存在 404 均取得证据。服务端主动吊销/到期仍 NOT VERIFIED，不能用无效客户端凭据替代。

endpoint 为用户本机实际部署的 http://127.0.0.1:5244/dav/；source/library=4/4，work/media=8/13 已由只读目录核对。凭据由本机 ACL + CurrentUser DPAPI 文件读取至内存，未进入源码、命令行或普通日志。实验适配器只转发固定真实资源，不合成媒体或 Range。

详细步骤、最终及失败记录、适配器边界见 [实测补充报告](15-real-remote-and-capability-evidence.md)；逐项状态见 [验收矩阵](12-remote-acceptance-matrix.md)；配置见 [REMOTE-SETUP](../config/REMOTE-SETUP.md)。最终证据为 [remote result](../evidence/local/remote-acceptance-2026-10-25T06-41-57-780Z/result.json)。

此前没有 endpoint、安全文件无法读取和早期播放器失败的原始证据全部保留，不再代表当前阻塞原因。尚未验收正式代理、自动重连、HTTP 专用业务错误、服务端权限到期或长时间远程稳定性。
