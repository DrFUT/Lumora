# Stage 1.6.1 — 安装身份兼容验收

## 结果：PARTIAL

已在 `9092d36` 实施安装器兼容层，并在 `2ce1aaf` 固化静态合同测试。合同测试通过：

```text
node --test tests/installer-identity-stage16.test.mjs
PASS
```

修复保留公开 product name `Lumora` 与 identifier `com.mycinema.app`，新增 `MyCinema` 旧卸载键和安装位置键的只读发现。新安装成功写入 Lumora 注册信息和稳定入口后，才清理旧注册信息；快捷方式仅在目标确认属于旧安装目录时迁移，用户数据目录不被访问。

当前机器没有可用的隔离 Windows 用户、Windows Sandbox 或 VM，因此未在 HKCU 中执行 NSIS 首装、1.1.1→1.1.2 升级或卸载。静态合同通过不等同于安装生命周期通过。
