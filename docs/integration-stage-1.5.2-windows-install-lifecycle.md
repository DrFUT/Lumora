# Stage 1.5.2 — Windows 安装生命周期

**完整NSIS首次安装/升级/卸载：BLOCKED。另发现RC1旧安装识别契约存在缺陷，当前RC1不能作为已验证的覆盖升级包发布。**

## 隔离环境与执行边界

当前非管理员，无Windows Sandbox、Hyper-V服务或常见VM工具；未确认独立Windows测试用户。`LUMORA_APP_DATA_DIR`和WebView2 Profile只隔离应用数据，不隔离HKCU、Shell目录、快捷方式、安装记录。因此没有在当前用户运行安装器/卸载器，也未创建用户、安装虚拟机或触碰现有安装。正式1.1.1安装包已获取并核验，本项阻塞原因不是缺旧安装包。

| 实际操作 | 本轮状态 |
|---|---|
| RC1安装向导、选择目录、安装、快捷方式、安装后启动 | BLOCKED：缺隔离Windows环境 |
| 正式1.1.1安装 → RC1安装器升级、目录选择/版本识别 | BLOCKED：缺隔离环境；并有下述静态身份缺陷 |
| 卸载及用户数据/自存文件实测保留 | BLOCKED：缺隔离环境 |
| WebView2缺失时bootstrapper/离线安装 | NOT TESTED |
| 原版NSIS脚本/正式包哈希和卸载策略只读审计 | 已完成；不能代替上列实际操作 |

## RC1升级身份缺陷

依据：正式1.1.1渲染脚本 `.release-dev/cargo-target/release/nsis/x64/installer.nsi` 与RC1 `.integration-rc1-build/release/nsis/x64/installer.nsi`，取证路径、文件SHA和相关行号已归档 `integration-stage15-evidence/package-audit-v2.json`。

| 契约 | 正式1.1.1 | RC1 |
|---|---|---|
| PRODUCTNAME | MyCinema | Lumora |
| 旧版本读取/卸载键 | HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\MyCinema | 同路径末段Lumora |
| 安装位置恢复键 | HKCU\Software\mycinema\MyCinema | HKCU\Software\mycinema\Lumora |
| 默认currentUser目录 | $LOCALAPPDATA\MyCinema | $LOCALAPPDATA\Lumora |
| 快捷方式 | MyCinema.lnk | Lumora.lnk |
| BUNDLEID | com.mycinema.app | com.mycinema.app |

`PageReinstall`仅读取当前UNINSTKEY，`RestorePreviousInstallLocation`仅读当前MANUPRODUCTKEY；WiX分支也要求当前名称/厂商匹配，不能匹配旧NSIS安装。RC脚本中没有兼容MyCinema的路径。BUNDLEID用于安装互斥等，并未用于NSIS旧版本注册表发现。

**静态可确定：仅有正式1.1.1注册表记录时，RC1的现有读取路径无法命中该旧版本/位置。** 预期普通用户会获得并列目录/卸载入口，而非既有版本化目录内升级；共用app-data和single-instance标识不能补上安装发现契约。具体安装向导行为仍未实测，不伪称发生过安装覆盖/数据丢失。尚无数据丢失证据。

## 卸载策略与风险

`src-tauri/nsis/installer.nsi:874`起，先检查稳定入口与versions子程序是否运行，再删除launcher状态/锁、安装器staging/update/damaged目录、versions、主入口、明确的资源文件、卸载器以及对应快捷方式/注册表记录。独立AppData数据库、config、history、cache和DPAPI目录没有被主动删除。

自存文件若位于安装目录根且不命中自有文件名，最终普通RMDir不会递归删除；若放入versions/.staging等自有递归目录则会被删除。这是静态策略，不是已完成卸载保留验收。不得在正式用户数据与安装目录混放的情况下直接测试卸载。

## 建议下一步（本阶段未实施）

先决定保留旧NSIS稳定身份，还是实现明确的MyCinema→Lumora安装记录兼容迁移；应保持Lumora展示名称与稳定安装身份可分别配置，不仅修改identifier。随后在隔离Windows用户/VM中，从正式旧安装器完整测试安装、升级、回退、卸载，输出独立RC2并重验。不得改写当前RC1、旧Tag、已发布1.1.1或真实用户注册表以迎合测试。

本阶段只验收既有RC1；未修改安装策略，也未重建候选包。当前缺隔离环境无法安全验证新的安装迁移，所以没有猜测性修改正式安装架构。
