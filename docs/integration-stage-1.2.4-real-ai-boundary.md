# Stage 1.2.4 外部真实模型边界

只读检查隔离资料中的 Jarvis Provider 元数据：没有配置真实 model/base URL，凭据目录没有加密凭据文件。没有读取、输出、猜测或写入 API Key。真实外部模型验收：**BLOCKED**（缺少用户凭据）。

本阶段使用的本地 SSE 服务均明确标记为 fixture，仅验证 OpenAI-compatible SSE、取消、超时、错误和生命周期，不计入真实模型 PASS。Jarvis 本身的 Provider 保存、DPAPI 路径、错误恢复和会话隔离由 38 项真实 Tauri Assistant 验收覆盖。
