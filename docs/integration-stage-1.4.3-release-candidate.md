# Stage 1.4.3 — Lumora 1.1.2 RC1

状态：本地候选构建成功；不等于正式发布或发布验收通过。

- 应用源码提交：`13f8d01930c1beb72e56510ca69d542127a2c6de`。构建前 tracked 工作区干净；768项应用/配置/构建输入 SHA256 见 `integration-stage14-evidence/rc1-build-inputs-v2.json`，打包时再次校验，无变化。
- 产品/PE：Lumora，ProductVersion/FileVersion=1.1.2，identifier=com.mycinema.app（沿用v1.1.1身份）。基础开发配置与旧产物未覆盖；使用独立 tauri.rc1.conf.json overlay。
- 前端 `.integration-rc1-dist`，37资产；保留 Cinema UI V2、Jarvis Embedded、Assistant、Companion；排除两个 cinema/*.test.mjs。mock.js和data/ui.js是原有Lumora UI兼容层及由原型生成的示例快照，不能当成真实用户片库或真实AI能力；正式查询经过现有服务。
- 编译 `.integration-rc1-build/release`，release优化构建；不启用debug测试hook。第一次误重复 --bins 被CLI拒绝（rc1-build.log），没有生成exe；验证保留前端资产后，以rc1.resume配置继续编译成功（rc1-build-v2.log）。CLI自动构建app和独立launcher，不启动Jarvis进程。
- NSIS `cargo tauri bundle --config src-tauri/tauri.rc1.conf.json --ci --no-sign --bundles nsis` 成功，rc1-bundle.log；打包前由CLI对exe写入bundle类型信息，交付哈希以完成该步骤之后为准。

## 完整目录与指纹

`D:\MyCinema.worktrees\lumora-jarvis-integration\output\release-candidate\Lumora-1.1.2-rc1\`

共644文件。`file-manifest.json`列出其余643文件的字节数及SHA256；自身SHA256 `6719bddb45287ac7d3a8d5f9031d055cfce682bc754ed1da35b9b437b50e7c3e`。

- `portable/app.exe` SHA256：`71be06e8eb6b3df626a46d31efa7778cbdb678e9dc265698f5a88e73f6c6402c`。
- `installer/Lumora_1.1.2_x64-setup.exe` SHA256：`0bca00e56751832b59ff9c4c00887c26277543c927d5d34c0739f4d18f549a51`，41661895字节。
- `installer/lumora-launcher.exe`为正式版本化安装协调器；便携包直接启动portable/app.exe。安装器把完整payload写入.staging/1.1.2，再发布到versions/1.1.2，稳定入口app.exe为launcher，不能混淆两个exe。
- portable必须整体保留，包含87,074,816字节Node、正式service/repository/scanner/migrations、16个mpv依赖DLL及许可证。没有Player.exe、Jarvis.exe或Python运行依赖。

## 安全与分发边界

逐文件核验644文件无差异，未发现数据库、个人历史、DPAPI密文、日志、.py、测试代码或API Key形态值，见rc1-resource-audit.json。源码中的credentials服务文件是存储实现，不是用户凭据。测试在打包完成后配置的本地SSE密钥仅存于.integration-runtime隔离profile，不进入候选目录。

exe与NSIS均Authenticode NotSigned；没有伪造签名，不使用任何私钥。RC关闭updater artifacts且endpoint为空，保留正式公共验证公钥；不具备线上更新分发配置，不猜测远端。WebView2 Evergreen为系统前置，NSIS保留Tauri标准缺失时bootstrapper机制；全新Windows/离线缺失运行时未测。

安装模板静态检查确认卸载检查各版本app进程、删除安装器自有路径、保留应用数据。没有对现有Lumora运行NSIS安装/升级/卸载，避免注册表和既有正式安装副作用；该部分NOT TESTED。另在全新worktree内隔离目录验证相同launcher的prepare/publish/seal/inventory和实际启动，不能替代完整安装/卸载。

本轮直接RC真实启动6/6PASS（3.19–6.38秒），不是历史30/30。完整原生验收见1.4.4。主包和原Stage1.2包都保持完整。不上传、不发布、不打Tag。
