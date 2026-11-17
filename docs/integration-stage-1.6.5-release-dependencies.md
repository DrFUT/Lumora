# Stage 1.6.5 — 发布依赖审查

## 签名

RC2 `portable/app.exe` 与 NSIS 安装器均为 `NotSigned`。未发现用户提供的正式 Authenticode 证书或时间戳配置。本阶段未生成临时证书，也未伪造签名结果。

## 外部模型

真实 Provider 凭据仍不可用，外部真实模型验收保持 `BLOCKED`。RC2 播放器验收使用本地 SSE fixture，只验证 Jarvis 请求/能力链路，不代表外部模型通过。
