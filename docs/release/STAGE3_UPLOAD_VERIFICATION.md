# Stage 3 upload and remote verification record

Date: 2026-11-21

GitHub Release: [DrFUT/Lumora-Releases v1.1.3](https://github.com/DrFUT/Lumora-Releases/releases/tag/v1.1.3)

GitHub API confirms both immutable assets exist:

| Asset | Size | GitHub digest |
|---|---:|---|
| `Lumora_1.1.3_x64-setup.exe` | 40029813 | `sha256:00c756dd801568b34805791c24fdb987204d6ebfe3d9736258ae2c17e27d52c7` |
| `Lumora_1.1.3_x64-setup.exe.sig` | 460 | `sha256:6325217a40b2fb2d6ef4fa9d522c01839ce6fb5f43dd68dc9bcbb5814aaf8271` |

The raw public manifest downloaded successfully and matches the local version, release URL, SHA-256 and signature binding. `node tools/updater_protocol_check.mjs` passes against the local installer, signature and manifest.

Direct installer download through the current environment timed out after 120 seconds with 4,382,667 bytes received, so a complete byte-for-byte local download comparison is **PARTIAL / NOT VERIFIED**. The GitHub API asset size and digest match the local artifact, but this does not replace a completed download in this environment. The local installer and signature are retained.
