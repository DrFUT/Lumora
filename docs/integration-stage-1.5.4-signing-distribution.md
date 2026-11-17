# Stage 1.5.4 — 签名与分发审计

**RC1应用、稳定launcher和NSIS安装包均为Authenticode NotSigned。签名与分发授权未就绪；没有生成证书、购买服务、签名或发布。**

`integration-stage15-evidence/signing-audit.json`保存三份PE的版本、SHA-256、Get-AuthenticodeSignature结果。Windows SDK x64 signtool `10.0.26100.0`可用；当前用户证书库未发现带私钥的代码签名证书。这不代表其他账户、HSM或云签名服务不存在，但没有可使用的既定正式签名配置。

Tauri RC overlay为 `src-tauri/tauri.rc1.conf.json`；实际NSIS `UNINSTALLERSIGNCOMMAND`为空。没有配置可信证书thumbprint、signtool signCommand或时间戳服务。工具存在不等于签名完成。

正式签名应覆盖应用payload/app.exe、稳定launcher、卸载器和最终安装器；应先签内部PE，再打包/签最终安装器，并在签名后重算全部清单/哈希，核验签名证书链、时间戳及安装后的签名。不能直接修改本次受保护RC1，也不能把Tauri updater的minisign签名或公开验证公钥当成Authenticode。

## 分发与更新

- 已有正式历史来源为私有GitHub仓库DrFUT/Lumora。`archive/versions/README.md`规定安装包本地保留、仓库仅归档说明/校验值；本阶段用户明确禁止上传/发布，所以没有进行GitHub归档、上传、远端下载校验或清理旧版。
- RC1仅本地候选。没有新增GitHub Release、Tag或自动更新元数据；不把本机路径称为远端归档。
- RC overlay清空updater endpoints、关闭createUpdaterArtifacts；底层开发配置仍有示例endpoint，不能据此声称线上更新已可用。未启用远端更新。
- 未签名用户下载可能遇到Windows未知发布者/SmartScreen提示；没有在干净Windows实测，因此不承诺具体提示或签名能立即消除信誉提示。
- 未来分发需提供完整安装包/便携目录及SHA256SUMS，远端下载核对大小/SHA；哈希只能证明一致性，不能代替可信发布者签名。私钥/DPAPI/用户数据库、个人历史不得打包。

## 用户待决事项

1. 采用正式代码签名证书/可信签名服务及其主体、密钥托管与时间戳方案，或明确接受未签名分发。
2. 明确分发目标/可见性；是否同时提供安装包和完整便携包。
3. 是否另行建设并启用正式自动更新endpoint、签名与回退渠道；当前保持关闭。

这些决策在当前安装升级缺陷及验收缺口解决前，不意味着具备发布条件。无需为完成本次其他检查提供或暴露私钥/真实API Key。
