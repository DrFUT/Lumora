# Lumora 1.1.3 Release Closure

Date: 2026-11-21 (Asia/Shanghai)  
Final status: **PARTIAL**

## Release assets

- Repository: <https://github.com/DrFUT/Lumora-Releases>
- Stable Release: <https://github.com/DrFUT/Lumora-Releases/releases/tag/v1.1.3>
- Stable endpoint: `https://raw.githubusercontent.com/DrFUT/Lumora-Releases/main/stable/latest.json`
- Installer: `Lumora_1.1.3_x64-setup.exe`, 40,029,813 bytes
- GitHub API digest: `sha256:00c756dd801568b34805791c24fdb987204d6ebfe3d9736258ae2c17e27d52c7`
- Signature asset: 460 bytes; GitHub API digest `sha256:6325217a40b2fb2d6ef4fa9d522c01839ce6fb5f43dd68dc9bcbb5814aaf8271`
- Raw Manifest matched version, URL, signature and SHA-256.
- Complete byte-for-byte installer download through the current network did not finish; repeated single and Range/resume attempts were slow and timed out. The API size/digest and local protocol checks match. The direct download item remains **PARTIAL**.

## Real upgrade

The isolated real Windows run installed 1.1.2 RC2, started it through WebView2, upgraded the same directory with the local 1.1.3 NSIS installer, restarted, returned version `1.1.3`, and preserved catalog, playback state/history, player configuration, and SQLite integrity. See [REAL_UPGRADE_1.1.3.md](REAL_UPGRADE_1.1.3.md).

The old RC2 binary could not be used to prove GitHub in-app detection because its historical updater endpoint is a placeholder. Exact automatic detection/download/signature/install from the old binary is **NOT VERIFIED**.

## Core regression

WebView2 IPC, Jarvis UI smoke, player configuration retention, playback history retention, WebDAV/OpenList settings UI, and user configuration retention passed in the real isolated run. External WebDAV/OpenList connectivity, PotPlayer playback, hardware, clean-machine installation, and model-backed Jarvis remain **NOT VERIFIED**. See [CORE_REGRESSION_1.1.3.md](CORE_REGRESSION_1.1.3.md).

## RC channel

- Private source overlay: `src-tauri/tauri.rc.conf.json` points to `https://raw.githubusercontent.com/DrFUT/Lumora-Releases/main/rc/latest.json`.
- Public RC channel reservation was pushed successfully; remote tree now contains `rc/.gitkeep`.
- No RC Manifest was fabricated because no separately signed RC asset exists. Stable remains isolated at `stable/latest.json` and v1.1.3 was not modified.

## Remaining issues

1. Complete remote installer download and byte-for-byte verification remain blocked by current network throughput/timeouts.
2. Old RC2 in-app detection is blocked by its historical placeholder endpoint.
3. External WebDAV/OpenList, actual PotPlayer playback, clean Windows, and hardware acceptance remain unverified.
4. No 1.1.3.1 decision is justified by this closure alone; create one only if a concrete release defect is reproduced after the missing acceptance environments are available.

No formal Stable v1.1.3 asset, tag, local historical installer, source Worktree, or user data was deleted or overwritten.
