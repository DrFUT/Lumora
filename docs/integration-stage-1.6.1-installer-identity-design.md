# Stage 1.6.1 — MyCinema → Lumora安装身份兼容设计

## 决策

保留对外 `Lumora` productName 和 `com.mycinema.app` identifier；只把 NSIS 的旧安装发现做成显式兼容层。新安装成功后唯一长期注册表身份为 Lumora，旧 MyCinema uninstall/location/language键只在新身份和新安装位置已经写入后删除。应用数据目录不迁移、不复制、不删除。

## 兼容读取

NSIS新增常量：旧 productName `MyCinema`、旧 uninstall key `HKCU/HKSHCTX\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MyCinema`、旧 manufacturer key `HKCU/HKSHCTX\\Software\\mycinema\\MyCinema`。`.onInit` 在 `SetContext` 后先查当前 Lumora键，若不存在再查旧MyCinema键，并保存实际 existing key/location key 变量。所有旧版检测、版本比较、目录恢复、旧卸载调用和旧launcher迁移读取这个选择结果。

## 安装与失败边界

发现旧MyCinema后，默认安装目录改为旧location key中的目录；不删除旧目录，也不先运行旧uninstaller。现有版本化launcher/payload流程在原目录内发布1.1.2。只有新payload、稳定入口、Lumora卸载项和快捷方式都写成功后，才删除旧MyCinema uninstall/location/language键；任何早退保留旧键和旧入口供恢复。

## 快捷方式

只对目标确实指向当前旧安装目录的 `MyCinema.lnk` 做目标检查；确认后删除旧名称快捷方式并创建 `Lumora.lnk`。不删除同名但指向其他目录的用户快捷方式。新Lumora shortcut始终指向新的稳定 `app.exe`。

## 卸载与数据

卸载仍只清理安装器拥有的文件、versions/staging/launcher状态和当前Lumora注册表项；不访问 `<app_data_dir>/Lumora`。旧键清理发生在升级安装成功后，而不是卸载时盲删。没有兼容旧key时，正常Lumora安装逻辑不变。

## 验证边界

先用静态合同测试和NSIS编译验证脚本；真实首次安装、1.1.1升级、快捷方式/控制面板、卸载及WebView2缺失场景必须在隔离Windows用户/VM中验证。当前环境未提供该隔离条件，不能以payload运行替代。
