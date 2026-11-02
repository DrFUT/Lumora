# Lumora 更新失败恢复实施报告

> 历史原型阶段记录。当前正式代码接入及真实 Tauri/NSIS 安装包验证见 [UPDATER_PRODUCT_MIGRATION.md](UPDATER_PRODUCT_MIGRATION.md)，不得将本文件 fixture 结果当作正式产品结果。

验证日期：2026-10-17。范围仅为更新安装失败恢复；没有部署服务器、生成生产密钥或发布正式版本。

## 结论

已实现并通过真实 Windows 进程故障注入的隔离恢复原型，不接入正式 Lumora NSIS 链路。正式产品仍使用 `tauri-plugin-updater 2.10.1` 的 NSIS 原位安装；该安装器会覆盖单一安装目录，没有事务回滚，因此本阶段不能声称正式产品已具备安装失败自动恢复。

## 已实现的原型

文件：

- `tools/lumora_launcher.rs`：独立 Launcher。
- `tools/lumora_launcher_fixture.rs`：只用于测试的 Windows fixture。
- `tools/lumora_launcher_e2e.mjs`：真实 Windows 故障注入脚本。

Launcher 使用 `<root>/versions/<version>/app.exe` 独立版本目录，不覆盖旧版本。`state.0` 和 `state.1` 是带校验和的双槽持久状态，写入使用临时文件、`sync_all` 和替换；最新有效 generation 被选中。状态包括 `active`、`previous`、`pending` 和有限次数 `attempts`。

更新状态机：

1. 候选包先复制到新版本目录。
2. 持久化 `pending=<candidate>`，`active` 仍指向旧版本。
3. 启动候选进程，等待 `LUMORA_HEALTH_FILE`，最多 5 秒；健康标记后再等待 750ms，确认进程没有立即退出。
4. 健康通过后才提交 `active=candidate` 并清空 pending。
5. 启动器被强制终止或下次启动发现 pending 时，恢复 `previous`。
6. 候选启动失败、超时或健康后立即退出时，写入回退状态并启动旧版本。
7. 连续失败达到 3 次后停止自动循环，保留版本和用户数据并报告人工修复。
8. Launcher 锁防止并发实例；强制终止后的陈旧锁在确认 owner PID 已退出后可恢复。

哈希和 Tauri Minisign/Ed25519 签名仍由正式 updater 在 stage 之前完成；Launcher 原型不替代这些真实性校验。用户数据目录从未被版本切换逻辑删除或覆盖。

## 真实 Windows 验证

命令：

```powershell
node tools/lumora_launcher_e2e.mjs
```

脚本在隔离的 `.rc-runtime/launcher-recovery-e2e` 中编译并启动真实 Windows Rust 进程。最终运行结果：**13/13 通过**。

| 用例 | 结果 |
|---|---|
| 旧版到新版正常升级、健康后提交 | 通过 |
| 新版立即崩溃并回退 | 通过 |
| 新版健康超时并回退 | 通过 |
| 健康标记后立即退出并回退 | 通过 |
| pending 阶段强杀 Launcher，下一次启动恢复 | 通过 |
| 候选健康检查阶段强杀 Launcher，下一次启动恢复 | 通过 |
| Launcher 并发及陈旧锁恢复 | 通过 |
| 一个状态槽损坏，使用另一槽恢复 | 通过 |
| 两个状态槽损坏，安全停机且不删数据 | 通过 |
| ACL 写权限拒绝 | 通过 |
| 连续失败限为 3 次，避免无限回滚/重启 | 通过 |
| 候选文件复制失败 | 通过 |
| 模拟磁盘不足：候选已复制但状态提交失败 | 通过 |

用户数据 marker 在所有场景中保持可读，旧版本目录没有被覆盖。ACL 用例使用临时隔离目录并在测试后移除 deny ACE；测试没有触碰正式安装目录。

## 正式链路审计结论

正式链路仍是：前端 `prototype/app.js` → `window.LUMORA.invokeSafe` → Rust `updater_check`/`updater_install` → `tauri-plugin-updater 2.10.1` → Windows NSIS。插件验证下载签名，Rust 对同一下载字节计算 SHA-256 并检查签名中的版本绑定；之后官方 Windows 实现通过 `ShellExecuteW` 启动 NSIS，并由 NSIS `/R` 启动安装目录中的程序。

当前 NSIS 包把 `app.exe` 和资源写入一个目录。它没有版本目录、独立稳定 Launcher、安装快照或重启后的未完成任务记录。仅把原型二进制或健康 marker 接到当前配置，不能消除 NSIS 中途写入损坏的风险，因此本阶段没有修改正式 `tauri.conf.json`、NSIS 模板或 `updater_install` 调用链。

## 未覆盖和限制

- “磁盘不足”使用受控的提交失败注入验证恢复边界，没有填满真实系统盘；真实磁盘耗尽、断电和强制电源丢失仍需在专用测试盘验证。
- 正式 Lumora 的版本目录迁移尚未实施：需要稳定 Launcher、子应用入口、NSIS 自定义模板、快捷方式/卸载逻辑迁移，并在正式签名包上重做旧版到新版和全部故障注入。
- 两个状态槽都损坏时只能安全停机并提示人工修复，不能凭空推断活动版本。
- Authenticode/EV 代码签名证书仍不是当前 updater 回滚机制的一部分；Minisign/Ed25519 公钥和生产私钥迁移仍按 `docs/UPDATER.md` 执行。

因此，**正式产品当前不能进入发布阶段**。本阶段交付的是已实测的隔离恢复实现和明确的正式接入阻断点，没有部署服务器、生成生产密钥或发布版本。
