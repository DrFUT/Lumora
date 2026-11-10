# Lumora 版本归档

## 1.1.1 GitHub Private Release

所有者明确授权以已发布私人 1.1.0 为版本基线，将 Cinema UI V2 与单进程原生播放器整合发布为 1.1.1；目标为私有仓库 `DrFUT/Lumora` 的 `v1.1.1` Release。记录见 [1.1.1](1.1.1/README.md)。新版本使用独立发布工作树，历史 LOCAL ONLY 资产策略不变；本轮不删除任何旧产物。远端上传及下载哈希核验由 Release 的构建记录登记，不以本地路径代替远端证据。

## 1.0.6 GitHub Release

所有者于 2026-10-25 明确授权“整理 1.0.6；上传 GitHub，删掉已上传 GitHub 的旧版”。该次授权将新构建 1.0.6 的归档目标设为私有仓库 `DrFUT/Lumora` 的 GitHub Release；以下四个历史构建的 LOCAL ONLY 策略继续有效。不得将本机路径视作远端副本，旧版仅在下载校验通过后精确清理。详见 [1.0.6 记录](1.0.6/README.md)。

## 历史本地归档

本目录仅保存经过身份识别且有选择的历史安装包副本。原始产物全部留在原路径。`app.exe` 是构建输出，不单独作为面向用户的正式历史安装包归档。

## 身份边界

- PE 文件版本、产品名、受控构建记录和 SHA-256 指纹用于识别；修改时间只作辅助信息。
- `local-*` 表示原产品身份的本地历史构建；不代表曾公开发布，也不代表签名或分发出处已验证。
- `test-only-*` 明确使用隔离测试身份、测试公钥/回环服务器或故障注入，仅供本地验收档案，禁止误认为可供用户安装的 Lumora 发布版。
- 没有证据支持的缺陷未作推断；SHA-256 不等于数字签名。

## 上传审查

四个安装包已复制到本地归档并核对原件 SHA-256，NSIS 压缩内容完整性检查均通过。解包审查发现可执行文件保留了编译器嵌入的 Windows 用户目录（构建路径），可能暴露构建机账户名。所有者在 2026-10-22 明确选择“安装包仅留本地，只上传说明和校验清单”。因此 Git 只纳入本目录的说明和校验值；所有 `artifacts/` 子目录（包括安装包及 `.sig` 旁文件）均被忽略。不得通过直接修改历史二进制来伪造原始指纹。

**存储策略：LOCAL ONLY。** 表格及 JSON 中的 `archive` 路径描述本机归档，不表示仓库含这些文件。克隆仓库只会获得说明和校验值；校验 `SHA256SUMS` 时须使用本机归档文件，并以本目录为工作目录。

扫描检查了原包、解包后的文件及文档的 ASCII/UTF-16LE 内容，包括私钥标识、已知令牌格式、引号中的凭据赋值、带口令的 URL 和敏感配置/数据库文件名；未发现私钥或已识别令牌特征。二进制跨控制字节产生的两次 URL 匹配经复核为误报。该启发式扫描不能证明不存在未知格式的敏感内容。扫描报告只在本地审计目录保存，不上传本机账户路径。

## 文件清单

| 分类/版本 | 归档文件 | 大小 | SHA-256 | 身份依据 |
|---|---|---:|---|---|
| local-1.0.0-f8df3ff6d011 / 1.0.0 (MyCinema) | `MyCinema_1.0.0_x64-setup.exe` | 24715916 bytes | `f8df3ff6d011d3493b7713209978afb9e853c195b343cc60bc29589ec9d7a88a` | Local provenance and docs/LUMORA_1P0_RELEASE_READINESS_20261012.md identify the 2026-10-12 Release build by exact 24715916-byte size and SHA-256. PE product version is 1.0.0. docs/LUMORA_1P0_ROUND40_C2_RELEASE_DECOUPLE_RESULT_20261012.md corrects an earlier overwritten build fingerprint; the surviving file is the final rebuilt package. Distributed/shipped identity and publisher signature remain unestablished. |
| local-1.0.0-fc4b8cf9f23a / 1.0.0 (MyCinema) | `MyCinema_1.0.0_x64-setup.exe` | 24877363 bytes | `fc4b8cf9f23aea6e3e82e2156f43e540f993ce1f7a8cd5cad25bc0225c800c6e` | Release NSIS product metadata 1.0.0 / MyCinema; exact SHA-256 and size match .rc-runtime/release-acceptance/historical-evidence.json. The original build source commit/date and distributed provenance remain UNVERIFIED; this directory is named by verified product version plus content fingerprint, not inferred chronology. |
| test-only-1.0.0-acceptance-9313a1df1340 / 1.0.0 (Lumora Release Acceptance) | `Lumora_Release_Acceptance_1.0.0_x64-setup.exe` | 38615664 bytes | `9313a1df1340294334b02c737ef244a403062e96b1b04599cb4ba51807f0fe51` | Exact hash, version and source fingerprint match package-build.json (2026-10-17T11:28:07.236Z) and final-artifact-check.json. Isolated acceptance identity, product name Lumora Release Acceptance, test public key, localhost HTTPS endpoint and injected NSIS failure hook: a Release test, never a production Lumora installer. |
| test-only-1.0.1-acceptance-0eccf3788b07 / 1.0.1 (Lumora Release Acceptance) | `Lumora_Release_Acceptance_1.0.1_x64-setup.exe` | 38615671 bytes | `0eccf3788b070cf7823fea6788cc991a140ed50cbfd374542ed745fa5a4481c8` | Exact hash, version and source fingerprint match package-build.json (2026-10-17T11:28:07.236Z) and final-artifact-check.json. Isolated acceptance identity, product name Lumora Release Acceptance, test public key, localhost HTTPS endpoint and injected NSIS failure hook: a Release test, never a production Lumora installer. |

签名旁文件（如有）也收录在 `SHA256SUMS.json`，逐一按字节核对。未归档的独立可执行文件、来源不明的 RC 构建、临时测试 fixture 和重复指纹留在原位，其逐候选路径/版本/大小/时间/SHA-256/PE 信息记录于 `.archive-audit/2026-10-22/artifact-inventory.json`（该审计目录本地保存、不上传）。

未决身份与本次构建验证见 `UNRESOLVED.md`。可供通用校验工具使用的相对路径清单见 `SHA256SUMS`。
