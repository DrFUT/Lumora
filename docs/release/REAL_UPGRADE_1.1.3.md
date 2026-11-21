# Lumora 1.1.3 real Windows upgrade evidence

Date: 2026-11-21 (Asia/Shanghai)

Environment: isolated local Windows directory `D:\MyCinema.worktrees\lumora-1.1.3\.rc-runtime\closure-preserve`; no production installation directory or user data was used.

## Evidence

1. Installed the local Lumora 1.1.2 RC2 NSIS candidate `Lumora_1.1.2_x64-setup.exe` with exit code `0`.
2. Started the installed application through the real Windows launcher/WebView2 path. CDP attached successfully; `updater_version` returned `1.1.2`, `channel_list`, `library_list`, and `player_config_get` returned `ok: true`.
3. Seeded an isolated catalog, playback position/history, and player configuration in the isolated user-data directory, then stopped the old process.
4. Installed the local Lumora 1.1.3 NSIS package over the same isolated directory with `/S /NS /UPDATE`; installer exit code `0`, and both `versions/1.1.2` and `versions/1.1.3` remained present.
5. Started the resulting installation through real WebView2. `updater_version` returned `1.1.3`; `channel_list`, `library_list`, and `player_config_get` returned `ok: true`.
6. SQLite verification after upgrade: catalog row `Closure Library` retained, playback position `123` / duration `3600` retained, one history row retained, and `PRAGMA integrity_check` returned `ok`.

## Result

**PASS for local real Windows installation/upgrade, restart, version, and user-data retention.**

The 1.1.2 RC2 production updater endpoint is still the historical placeholder, so the exact “old installed app discovers 1.1.3 from GitHub and performs the in-app download” path is **NOT VERIFIED**. The local installer replacement proves NSIS/version/data behavior only.
