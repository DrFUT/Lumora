# Lumora 1.1.3 core regression evidence

Date: 2026-11-21

Real Windows/WebView2 run used the isolated upgraded installation described in [REAL_UPGRADE_1.1.3.md](REAL_UPGRADE_1.1.3.md).

| Area | Result | Evidence / limit |
|---|---|---|
| WebView2 startup and IPC | PASS | Real process attached over CDP; `channel_list`, `library_list`, `player_config_get` succeeded |
| Jarvis | PASS (UI smoke) | Real WebView2 showed `JARVIS 推荐`; model-backed/remote Jarvis behavior was not exercised |
| Player configuration | PASS | Existing player configuration survived upgrade and was returned by IPC |
| Playback history | PASS | Seeded playback state/history survived; SQLite integrity remained `ok` |
| WebDAV/OpenList UI | PASS (UI smoke) | Real WebView2 opened the WebDAV/OpenList source settings panel; no external endpoint was used |
| WebDAV/OpenList external connection | NOT VERIFIED | No external credentials/endpoint was exercised |
| Actual media playback | NOT VERIFIED | No real PotPlayer/media device was used in this closure run |
| User configuration | PASS | `player.json` survived and retained its configured path |

Node/Rust/Playwright fixture checks remain supporting evidence only; they do not replace the real-process results above.
