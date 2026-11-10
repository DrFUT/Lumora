# Lumora Cloud 运维手册（对应版本 0.2.2）

> 本手册只写**已在服务器上实测过的**命令与数字。凡未实测的项均标注「未演练」。
> 目标机：腾讯云 Lighthouse `lhins-rvyglwci`（ap-beijing，Ubuntu，`/dev/vda2` 50 GB）
> 运维通道：腾讯云 TAT。**SSH 未加固前不要依赖 SSH**（见 §6）。

## 0. 固定事实（改前先核对）

| 项 | 值 | 核对命令 |
|---|---|---|
| Node | `/opt/lumora-cloud/node/bin/node`（v24.22.1，**不在 TAT 的 PATH 里**） | `…/node -v` |
| 应用目录 | `/opt/lumora-cloud/app`（root:root，644） | `ls -ld` |
| 环境文件 | `/etc/lumora-cloud/lumora-cloud.env`（640 root:lumora-cloud，450 B） | `ls -l` |
| 数据目录 | `/var/lib/lumora-cloud`（750 lumora-cloud） | `ls -ld` |
| 数据库 | `/var/lib/lumora-cloud/cloud-development.sqlite`（600，81920 B 基线） | `ls -l` |
| 滚动备份 | `/var/lib/lumora-cloud/backups/rolling`（700 `lumora-cloud`，保留 14 份，当前 2 MB） | `ls -1 \| wc -l` |
| 备份父目录 | `/var/lib/lumora-cloud/backups`（**711 root:root**，仅可穿越、不可列目录） | `ls -ld` |
| root 归档 | `/var/backups/lumora-cloud`（700 root，服务账号**读不到**） | `runuser -u lumora-cloud -- ls` |
| 维护定时 | `03:17 + 随机 ≤5 min`（`RandomizedDelaySec=300`，`Persistent=true`） | `systemctl cat lumora-maintenance.timer` |
| 新鲜度检查 | 每小时 `:07`（`Asia/Shanghai`），unit `lumora-maintenance-check` | `systemctl list-timers` |
| 监听 | 仅 `127.0.0.1:8787` | `ss -lntp \| grep 8787` |
| 时区 | `Asia/Shanghai`（CST）；系统单元里的 `OnCalendar` 按 **CST** 解释 | `timedatectl` |
| 开机自启 | `lumora-cloud` / `lumora-maintenance.timer` / `lumora-maintenance-check.timer` **均 enabled**（2026-10-23 补齐 cloud 服务的 wants 链接） | `systemctl is-enabled …` |

---

## 1. 部署前检查清单

逐条打勾，任何一条不满足就**不要开始**部署。

- [ ] 目标机当前服务健康：`systemctl is-active lumora-cloud` = `active`
- [ ] 当前版本已知：`node lc-probe.mjs http://127.0.0.1:8787/readyz` 记录 `version` 与 `build`
- [ ] 磁盘余量 ≥ 待部署包 × 3：`df -h /`（当前 38 GB 可用）
- [ ] 备份刚跑过且新鲜：`cat /var/lib/lumora-cloud/ops/last-success.json` 里 `at` 在 26 h 内
- [ ] 本次变更的文件清单与哈希已算好（本地 `sha256sum`）
- [ ] 已做**变更前备份**（两件都要）：
  - 应用目录：`tar -czf /var/backups/lumora-cloud/app-<TS>.tgz -C /opt/lumora-cloud app`
  - 数据库：`systemctl start lumora-maintenance.service`（会写一份 `run-<TS>/` 快照）
- [ ] 回滚路径可用：解包 tgz 后单独跑 `node --test test/`（旧版本用例数不同，属正常）
- [ ] 传输校验方式已定：分片逐片 `sha256sum` + 整包 `sha256sum`（见 §2）
- [ ] 三个单元都是开机自启：`systemctl is-enabled lumora-cloud lumora-maintenance.timer lumora-maintenance-check.timer`
- [ ] 不在生产窗口做 `CLOUD_ENV=production` 切换（当前是 development）

---

## 2. 部署步骤（TAT 通道，实测可用）

1. **打包**：只打改动的文件，`tar -czf d.tgz <files>`，记下整包 sha256。
2. **压缩再传**（README 这类纯文本收益明显：12150 B → gzip 5843 B → b64 7792 B → 5 片）：
   `gzip -9 -c file > f.gz` → `base64 -w0 f.gz` → 每 1900 B 一片。
3. **逐片落盘并立刻校验**：`printf '%s' '<chunk>' > /tmp/rd/rcNN && sha256sum /tmp/rd/rcNN | cut -c1-16`
   与本地逐片哈希比对，**不合格的那片重传，不要凑**。
4. **重组并校验整包**：`cat rc?? | tr -d '\n' > r.b64 && base64 -d < r.b64 | gunzip > README.new`
   → `sha256sum README.new` 必须等于本地值。
5. **安装**：`install -o root -g root -m 644 <file> /opt/lumora-cloud/app/<path>`
6. **复核**：安装后再算一次哈希，必须与本地一致（防 Windows tar 带进来的 UID 污染）。

> 实测：本轮 5 片逐片哈希 `ff3c433c/ c215f0fc/ 61a767ee/ 01de667e/ 916b9a4f`，重组后 `16297f91c468baaf`，安装后一致。

---

## 3. 部署后验证

按顺序做，**任何一步失败即回滚（§5）**：

| # | 检查 | 通过判据 |
|---|---|---|
| 1 | 服务状态 | `systemctl is-active` = `active`，`NRestarts` 不增长 |
| 2 | 存活 | `GET /healthz` = 200，`version` 是期望版本 |
| 2b | 开机自启 | `systemctl is-enabled lumora-cloud` = `enabled`（重启后能自己起来） |
| 3 | 就绪 | `GET /readyz` = 200，`checks.database=ok`、`checks.cursor_key=persistent` |
| 4 | 构建指纹 | `/readyz` 的 `build` 与暂存副本一致（改的是运行期源码时） |
| 5 | 鉴权边界 | `GET /v1/sync` 无令牌 = **401** |
| 6 | 分页契约 | 用临时会话拉一页，确认返回含 `items/next_cursor/end_cursor/has_more/snapshot_through` |
| 7 | 日志 | `journalctl -u lumora-cloud -n 20` 无 `error` |
| 8 | 定时任务 | `systemctl list-timers 'lumora-*'` 两个 timer 都有 NEXT |
| 9 | 库完好 | 下一次维护 `PRAGMA integrity_check` = `ok`，行数与基线一致 |
| 10 | 收尾 | 删除临时会话行、临时令牌文件、临时脚本 |

> 纯文档变更（如 README）**不需要重启**：`build` 指纹不包含文档，实测安装后 `/readyz` 的 `build` 未变（`18fd2f12fd838165`）。

---

## 4. 备份与恢复

### 4.1 备份（自动）

- 入口：`maintenance.mjs` → 保留清理 → `VACUUM INTO` 在线快照 → `integrity_check` + 行数 → 轮转 → 心跳
- 定时：`lumora-maintenance.timer`（`OnCalendar=*-*-* 03:17:00` + `RandomizedDelaySec=300` ⇒ 实际 03:17–03:22 CST 之间触发；`Persistent=true` 表示关机错过会补跑）
- 手动跑一次：`systemctl start lumora-maintenance.service`；看结果 `systemctl show … -p Result -p ExecMainStatus`
- 退出码：`0` 成功 / `1` 失败 / `3` 容量拒绝 / `5` 备份过期或从未成功（`--check` 专用）

### 4.2 容量预算（实测 + 推算）

`need_mb = ceil(db_mb) × (keep + 1)`（keep 默认 14 → 15 倍），另需一份 `VACUUM INTO` 写入峰值。

| 库大小 | 14 份备份约需 | 现盘（38 GB 可用）结论 |
|---|---|---|
| 80 KB（当前） | 15 MB | 富余，实测占用 2 MB |
| 100 MB | ≈1.5 GB | 可接受 |
| 1 GB | ≈15 GB | 偏紧，需监控 |
| 2.4 GB | ≈36 GB | **临界**：30 min 前必须扩盘或降 `CLOUD_BACKUP_KEEP` |

预算不足时只告警（`retention_budget_short`，`ok:false`）**仍会完成当天备份**——拒绝会比告警更糟。

### 4.3 恢复（从备份到可用）

1. 选一份备份：`ls -1t /var/lib/lumora-cloud/backups/rolling/run-*/lumora-*.sqlite | head -1`
2. **先验完整性再动手**：`node restore-drill.mjs <file>` → 5 步全绿、exit 0；
   若 `checksum does not match its manifest` → 换下一份，别用。
3. 停服务：`systemctl stop lumora-cloud`
4. 原位恢复：`cp <backup.sqlite> /var/lib/lumora-cloud/cloud-development.sqlite`，`chown lumora-cloud:lumora-cloud`，`chmod 600`
5. 起服务：`systemctl start lumora-cloud`；按 §3 第 1–4 步验收
6. 记账：把「为什么恢复、恢复到哪个时间点、丢了哪些数据」写进变更记录

> 实测 RTO：80 KB 库的 `restore-drill` 端到端 **≈103 ms**（预算 30 min 占 0.006%）。
> ⚠ 该结论只对当前数据量成立；库上到 GB 级必须重测。

### 4.4 恢复演练（不碰线上）

`restore-drill.mjs` 全程只读备份、副本落 `mkdtemp`、结束即删；实测演练前后线上库 81920 B / mtime 不变。

---

## 5. 回滚

### 5.1 三级结论（不要混为一谈）

| 级别 | 状态 | 证据 |
|---|---|---|
| 回滚包完整性 | **通过** | `app-20261023-115624.tgz` 45997 B / 31 文件，解包后 `node --test test/` = **32/32** |
| 隔离环境回滚演练 | **通过** | 见 §5.2 全部项 |
| 真实线上回滚 | **未执行** | 本轮没有真的替换线上目录 |

### 5.2 回滚步骤（隔离环境已按此逐步验证）

1. `systemctl stop lumora-cloud`
2. `mv /opt/lumora-cloud/app /opt/lumora-cloud/app.<旧版本>.bak`
3. `tar -xzf /var/backups/lumora-cloud/app-<TS>.tgz -C /opt/lumora-cloud`
4. `systemctl start lumora-cloud`
5. 成功判据：`/readyz` 200 且 `version` = 目标旧版本；`/healthz` 200；`GET /v1/sync` 无令牌 401

**隔离演练实测（模拟 `/opt`，端口 18791，库为备份副本）**：

- 配置兼容：直接用**当前生产 env 文件**（仅覆盖 `CLOUD_PORT/CLOUD_DB_PATH/CLOUD_BACKUP_DIR/CLOUD_DATA_DIR`）即可启动 → `/readyz` 200 `version 0.2.1`、`cursor_key: persistent`
- 数据库兼容：0.2.1 打开**当前版本库副本**，`integrity_check=ok`；写入后（注册 1 个用户）`users 1→2`、`email_actions 0→1`，完整性仍 `ok`
- 关键接口：`GET /v1/sync` 无令牌 401；带令牌第一页 `items=2 has_more=true end_len=122 snap=3`，第二页 `has_more=false snap=null` → **分页契约与 0.2.2 一致**
- 游标：0.2.1 与 0.2.2 共用同一个 `CLOUD_CURSOR_SECRET`，`cursor_key_persistent=true` ⇒ **回滚不再导致全量失效**（早期每进程随机 key 的问题已消失）
- 步骤演练：在 `/tmp/rbsim/opt` 上按 §5.2 第 2–3 步操作，产出目录 `package.json` = 0.2.1，`maintenance.mjs` = `c4153106…`，起服后 `/readyz` 200

### 5.3 回滚代价（必须提前知情）

- 回滚**不会**丢数据（DB 未变），但 0.2.2 期间写入的 `sync_changes` 若含 0.2.1 不认识的字段，旧代码会忽略而非报错——**属未知行为，未验证**。
- 回滚后 `package.json` 版本回 0.2.1，但 `build` 指纹仍为 `18fd2f12fd838165`（两版运行期源码相同）⇒ **不能只用 build 指纹判断版本，必须看 `version`**。

---

## 6. 故障排查

| 现象 | 先查 | 实测得到的真相 |
|---|---|---|
| `node -v` 报 `command not found` | TAT 的 PATH 不含 node | 真实路径 `/opt/lumora-cloud/node/bin/node`；不是「没装 node」 |
| `systemctl start` 连续失败、`ExecMainStatus` 却是 0 | `systemctl show -p Result` | 10 s 内打 ≥6 次会命中 systemd 默认 `burst=5` → `start-limit-hit`；**只看 ExecMainStatus 会误判成功**。用 `systemctl reset-failed` 恢复 |
| 维护任务 exit 3 | `last-failure.json` / journal 的 `ops_aborted_disk_low` | 容量闸门在备份**之前**判断，磁盘不足时**不产生任何备份目录**（防止半份假备份） |
| 备份目录里出现 `run-*` 但没有 `.manifest.json` | 心跳 `backups_incomplete` | 异常退出残留，**不会自动删**（保留现场），需人工判断后清理 |
| 心跳 `retention.ok=false` | `need_mb` vs `free_mb` | 预算不足只告警、备份照做；要根治得扩盘或降 `CLOUD_BACKUP_KEEP` |
| `--check` exit 5 | `last-check.json` 的 `event` | `backup_never_succeeded` = 从未成功；`backup_stale` = 超 26 h |
| `/v1/tmdb/*` 返回 503 | `/readyz` 的 `checks.tmdb` | `tmdb_not_configured`：没配 key，**fail-closed**，不是故障 |
| `/v1/tmdb/images/*` 返回 502 + HTML | 上游状态透传 | 图片走 `image.tmdb.org`（**可达**），502 多为上游 404；API 主机 `api.themoviedb.org` 才是被封的那个 |
| 定时任务时间对不上 | `timedatectl` | 系统时区 `Asia/Shanghai`；`OnCalendar=*:07:00` 指 CST 每小时 7 分 |

**排查纪律**：先看 `Result` 再看退出码；先分「本地检测」和「外部告警」；不要用 `pkill -f <路径>` 杀服务（`node server.mjs` 的 cmdline 不含路径，杀不掉），用 `ss -lntp` 找 PID 再 `kill`。

---

## 7. 告警：本地检测 ≠ 外部告警

| 层次 | 现状 | 能发现什么 | 发现不了什么 |
|---|---|---|---|
| 进程/服务 | systemd `Restart=on-failure` | 进程崩溃（自动拉起） | 逻辑错误、备份失败 |
| 维护任务 | 单元退出码（0/1/3/5）+ journal | 维护失败、容量拒绝、备份过期 | 主机整体失联 |
| 心跳文件 | `ops/last-success.json`、`last-failure.json`、`last-check.json`（0600） | 最近一次成功/失败的时间与原因 | 目录随卷一起丢时什么都读不到 |
| 带外检查 | `lumora-maintenance-check.timer`（每小时 :07，独立进程） | 心跳缺失/过期（exit 5） | 同样依赖本机 journal |
| 外部告警 | **未配置**（`CLOUD_ALERT_WEBHOOK` 为空，单元也无 `OnFailure=`） | —— | 无人值守时**没有任何人会被叫醒** |

结论：目前只有「本地留痕 + 失败状态」，**没有主动通知**。三层落点（ops 目录 / 备份目录 / `/var/log`）都在同一块盘上，盘挂了会一起没。真正的兜底需要外部通道（webhook 或云监控），属待决策项。

---

## 8. 已知风险

1. **无外发告警**：故障只能在有人登录时被发现。
2. **备份与数据同盘**：14 份副本与库在同一块 `/dev/vda2`；盘损即全失。
3. **SSH 未加固**：22 对 `0.0.0.0/0` 开放，密码/root 登录状态未动，等用户公钥在新会话验证。
4. **无 TLS**：只有回环 8787，公网不可达；一旦要公网必须补域名+备案+反代+证书。
5. **无邮件通道**：`production` 启动会被闸门直接拒绝（这是期望行为）。
6. **TMDB API 被封**：`api.themoviedb.org` DNS 污染 + TCP 黑洞；图片 CDN 正常。
7. **RTO 结论有前提**：103 ms 只对 80 KB 库成立。
8. **`ExecMainStatus` 会误导**：配合 `start-limit-hit` 时显示 0，判据必须用 `Result`。
9. **回滚未真演练**：隔离环境通过 ≠ 线上按过回滚按钮。
10. **防火墙 80 端口规则冗余**：对全网开放，但主机无 80 监听、也未安装任何 web 服务器（2026-10-23 只读核实）。当前用途仅「为将来 ACME HTTP-01 预留」。
11. **远程桌面 `13389` 实际未加密**：`/etc/xrdp/xrdp.ini` 虽写 `ssl_protocols=TLSv1.2, TLSv1.3`，但 journal 显示 `Cannot read private key file /etc/xrdp/key.pem: Permission denied` ⇒ xrdp 拿不到证书，`security_layer=negotiate` 会退回 **RDP 标准安全层**（弱加密/凭据保护不足）。访问面已由防火墙限制到单一源 IP，风险可控但未消除。
12. **管理员源 IP 是动态的**：`last -i` 显示 10-15 从 `111.15.79.98` 登录、10-23 从 `111.15.214.98` 登录，同属 `111.15.x.x` 运营商地址池 ⇒ 防火墙 `13389` 的单 IP 白名单会随换网失效，可能连不上救援通道。
13. **journal 无显式上限**：当前 136 MB，`journald.conf` 的 `SystemMaxUse` 为注释（走默认≈磁盘 10%）。长期运行需关注，但不影响服务。
14. **恢复演练未自动化**：目前只能人工触发 `restore-drill.mjs`；自动化需要新增脚本+单元，属源码变更（见 §9 CR-1），不在运维侧临时改。


---

## 9. 待实施变更需求（交代码开发 Agent，运维侧不临时改源码）

### CR-1：定期自动恢复演练（优先级 P2，零成本、无暴露面）

**问题**：`restore-drill.mjs` 只能人工触发，`lumora-maintenance` 与 `--check` 都不做「备份能不能恢复」的验证；一旦备份文件本身损坏而 manifest 也被同步破坏，`--check` 只看时间戳会报 `backup_fresh`（假绿）。

**需求**（不改现有接口，纯新增）：
1. 新增 `drill-latest.mjs`（或给 `restore-drill.mjs` 加 `--latest <dir>` 参数）：在 `run-*/` 子目录中按时间挑最新一份 `.sqlite`，调用现有 `restoreDrill()`，把 `{ ok, backup_file, steps }` 打到 stdout，`ok=false` 时退出码 `4`（与现有 `0/1/3/5` 不冲突）。
2. 新增 `ops/lumora-restore-drill.service`（oneshot，复用 maintenance 的沙箱与 `Environment`）与 `.timer`（建议 `OnCalendar=Sun *-*-* 04:17:00`，`Persistent=true`）。
3. 在 `test/cloud.test.mjs` 里补一条用例：目录里只有一份坏备份时，`drill-latest` 退出码为 `4` 且 stdout 含 `ok:false`。
4. 同步 `README.md` 运维章节与本文档 §4.4。

**验收判据**：手动 `systemctl start lumora-restore-drill.service` → `Result=success`、`ExecMainStatus=0`；放入坏备份后手动触发 → 单元 `failed`（`Result=exit-code`），journal 含 `ok:false`，且**线上数据库 mtime 不变**。

**回滚**：`systemctl disable --now lumora-restore-drill.timer`，删除两个单元文件，`daemon-reload`；应用目录回滚包见 §5.1。

### CR-2：`--check` 增加「可恢复性」抽样（可选，P3）

在不引入新定时的前提下，让 `--check` 每周日额外对最新备份跑一次只读 `integrity_check`（读副本，不动线上库），把结果写进 `last-check.json` 的 `restore_sample` 字段。与 CR-1 二选一即可，不建议同时做。
