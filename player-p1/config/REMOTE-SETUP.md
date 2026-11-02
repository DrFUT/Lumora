# 真实 WebDAV/OpenList 验收配置

远程验收只能使用本机安全配置。`remote-webdav.example.json` 只包含 endpoint、Lumora 的 `source_id`/`library_id`、媒体相对路径和测试参数；它不应包含密码或令牌。

建议把实际凭据保存为 `%LOCALAPPDATA%\Lumora\secrets\player-p1-webdav.json`，并将 `LUMORA_P1_SECRET_FILE` 指向该文件。凭据文件格式如下：

```json
{"schemaVersion":1,"username":"...","password":"..."}
```

Bearer 服务可以使用 `{"schemaVersion":1,"bearer_token":"..."}`，同时把普通配置的 `auth.mode` 设为 `bearer`。文件权限应限制为当前 Windows 用户；不要把文件放入仓库、`evidence`、普通日志、PowerShell 历史或命令行参数。

探针现在强制检查凭据文件 ACL：仅允许当前用户、SYSTEM 和 Administrators 的 Allow 条目，拒绝仓库内明文和重解析点。支持 Windows DPAPI CurrentUser 文件封套：`{"schemaVersion":1,"protection":"dpapi-current-user","protectedPayload":"<base64 ciphertext>"}`；只有这种加密文件允许放在忽略的 `player-p1/evidence/local/`。解密内容只通过子进程管道进入内存，不能手动运行/重定向 `read-remote-secret.ps1`。可运行 `config/configure-local-webdav.ps1` 在隐藏输入提示中配置；脚本拒绝覆盖既有文件，并只创建隔离本地文件。

普通配置中的 `source_id`、`library_id` 必须是现有正整数 ID。`endpoint` 包含 WebDAV 根路径（例如 `/dav/`），`media_path` 为该根下的相对路径，不能含域名、查询字符串、userinfo 或签名令牌；如果 OpenList 只提供带签名地址，需先定义安全地址解析适配器，再验收，不能把签名塞入日志。`auth.mode` 支持 `basic`、`bearer`、`none`；无鉴权也应使用 ACL 保护的空凭据 JSON `{"schemaVersion":1}`。默认 HTTPS；只在明确的目标 LAN HTTP 环境中显式配置 `allow_insecure_http=true`。

HTTP 探针最多读取 64 KiB 响应样本并取消剩余 body，不下载整部 4K 电影；禁止自动跳转，避免向未确认的目标转发鉴权。报告只保留源站 origin 和脱敏资源名、HTTP 状态、合法数字 Content-Range。Range 通过要求为实际 `206`、请求起始偏移匹配、完整资源大小明确；HTTP Range 成功不能替代 libmpv 随机 seek 验收。

探针通过 `LUMORA_P1_REMOTE_CONFIG` 指定普通配置文件，通过 `LUMORA_P1_SECRET_FILE` 指定凭据文件。它只输出脱敏 JSON，永远不打印 `Authorization`、用户名、密码或令牌。没有两个环境变量、占位 endpoint、source/library 标识或真实媒体路径时，结果为 `BLOCKED`。

验收必须使用真实 WebDAV/OpenList endpoint，并记录服务实际返回的 HTTP 状态、`Accept-Ranges`、`Content-Range`、随机 seek、主动断流、恢复、权限失效和 404/资源不存在行为。**真实 AList/OpenList 可以部署在回环地址**，这与模拟 Range HTTP 不同。2026-10-25 已确认用户指定 `http://127.0.0.1:5244/dav/` 的实际 AList v3.63.0 与 DAV 响应；普通配置须记录 `service_identity: {"kind":"alist","version":"v3.63.0","verified_real_service":true}`，不能仅凭回环 URL 宣称远程媒体验收通过。文件协议和模拟 Range HTTP 不计入验收。

用户已创建 DPAPI 文件；受限 Codex 桌面/token 无法读取该 ACL 文件，须在凭据所属的普通用户 PowerShell/桌面执行脚本。`remote-discovery.mjs` 会先确认服务身份，再用安全文件鉴权执行 Depth=1 PROPFIND；资源路径只保存本机 `evidence/local/webdav-discovery-20261025.json`，不输出密码或签名 URL。


2026-10-26实际配置已在 evidence/local/webdav-acceptance-config.json 填妥：endpoint、source/library=4/4、work/media=8/13、编码相对路径、Basic方式、明确loopback HTTP例外、Range和超时。remote-session/remote-discovery可默认使用已知DPAPI文件，remote-webdav前置探针仍读取环境变量。普通PowerShell子进程使用仅本进程ExecutionPolicy Bypass运行本项目读取脚本，不修改系统策略；ACL检查使用.NET避免Get-Acl自动加载故障。真实证据见报告15。
