# Lumora 1.1.2 — Stage 1.7.0 基线核验

核验日期：2026-11-18（Asia/Shanghai）。当前分支为 `integration/lumora-jarvis-v1.1.1`，HEAD 为 `f87023d45f2d824e91517b1d10a42c6ad0ee54d6`，工作区开始时无未提交修改。

受保护 RC2 目录 `output/release-candidate/Lumora-1.1.2-rc2-stage16-6e0e412` 共 642 个文件。当前重新计算的哈希与 Stage 1.6 记录一致：

- `portable/app.exe`: `f41f32a6b7b57febb2fe05e3a7a9139ffeb32c2f1f502b3e0a48c4b61b2b61c0`
- `installer/Lumora_1.1.2_x64-setup.exe`: `c77b84cd8e592c431be1c324fd50746f2fe11b7012b2553791dea7412d8aaca7`

RC2 来源是 Stage 1.6 独立构建，源码包含安装器兼容提交 `9092d36`、Cinema 修复提交 `6e0e412` 及其后报告提交；RC2 本身未被重建或覆盖。

Stage 1.6 的真实验收记录为 32 PASS / 1 BLOCKED。唯一 BLOCKED 是 Cinema 原生输入验收中的前台 owned host/controls 控制边界，随后测试主动停止；没有 30 次真实唤醒循环。安装器身份只有静态合同通过，尚无 HKCU 安装生命周期证据。

当前机器为 Windows 24H2、非管理员。Windows Sandbox 与 Hyper-V 功能查询均返回“请求的操作需要提升”，没有发现可用 VM runner。未执行管理员操作、未修改系统虚拟化设置，也未在日常 HKCU 运行 NSIS。

Stage 1.7 的安全结论：RC2 哈希和历史产物均保持；隔离安装验收与 30 次真实 Cinema 唤醒仍待合法环境或人工操作，不能在本轮标记 PASS。
