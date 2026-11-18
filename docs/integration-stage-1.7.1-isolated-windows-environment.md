# Stage 1.7.1 — 隔离 Windows 环境

## 结果：BLOCKED

当前主机为 Windows 24H2，Codex 进程不是管理员。对 `Containers-DisposableClientVM` 和 `Microsoft-Hyper-V-All` 的查询均返回“请求的操作需要提升”；服务检查只发现停止状态的 `hvhost`，没有可用 `vmcompute`/`vmms`、`Get-VM` 或 VM runner。

本阶段未启用 Sandbox/Hyper-V，未安装组件，未执行管理员操作，也未在日常用户 HKCU 运行 NSIS。没有合法的隔离环境可以同时安装真实 1.1.1、安装 RC2、重启并检查注册表/快捷方式/卸载行为。

需要用户或管理员后续提供一个可丢弃的 Windows Sandbox/VM，并将 1.1.1 安装器和 RC2 安装器放入该环境。此项之外的安全检查已继续完成。
