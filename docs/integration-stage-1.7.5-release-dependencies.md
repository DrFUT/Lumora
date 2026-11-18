# Stage 1.7.5 — 签名和分发依赖

## 结果：BLOCKED / 待决策

- RC2 `portable/app.exe` 和 NSIS 安装器均为 `NotSigned`。
- 未发现正式 Authenticode 证书、时间戳服务配置或用户授权的签名工具链。
- 未生成临时证书，未伪造签名成功。
- 外部真实模型凭据仍不可用，保持 `BLOCKED`；RC2 真实验收中的本地 SSE 仅为测试夹具。
- 未推送、未发布 GitHub Release、未创建正式 Tag，自动更新端点仍未启用。

正式发布前需要用户决定：提供正式代码签名证书/时间戳配置；提供隔离 Windows 验收环境；提供真实模型凭据（如需进行真实模型验收）。
