# Lumora

*A cinema shaped by your memories.*

Lumora / MyCinema is a Windows personal cinema and media library. It combines local and WebDAV media sources, a SQLite catalog, cinema-style browsing, and external PotPlayer playback.

**Portfolio source display · All Rights Reserved.** No open-source license is granted for the original project. See [Copyright](COPYRIGHT.md) and [Third-party notices](THIRD_PARTY_NOTICES.md).

## Core features — implemented

- Local-folder and WebDAV source configuration, media discovery, persistent scan jobs and library management. Compatible OpenList endpoints can be configured through WebDAV; there is no dedicated account-login integration.
- TMDB search, matching and metadata presentation, with a user-supplied API key.
- Home Hero presentation, channels, detail views, personal albums and viewing settings.
- Playback history, playback position, completion state and continue-watching views.
- User-installed PotPlayer playback through a Rust adapter; WebDAV playback uses a loopback HTTP range gateway.
- Local recommendations based on genre affinity, viewing progress and albums.

Media files and credentials are supplied by the user. The repository does not include a personal catalog, service account, database or media collection.

## Screenshots

Screenshots are withheld pending privacy and artwork-rights review (**SCREENSHOT-BLOCKED**). No existing personal-library capture is approved for this repository. The browser interface includes demonstration fixtures; these are not a user's scanned library.

## Technology

| Layer | Implementation |
|---|---|
| Windows desktop | Tauri 2, Rust edition 2024, Microsoft WebView2 |
| Interface | HTML, CSS, JavaScript |
| Application services | TypeScript, Node.js built-in SQLite and type stripping |
| Persistence | SQLite, repository modules, eight versioned SQL migrations |
| Integrations | WebDAV, TMDB, user-installed PotPlayer |
| Verification | Node test runner, Playwright, TypeScript checks, Rust tests |

There is no React, Vue or Vite application. Node.js is also used by the desktop service process; it is not just a development dependency.

## Architecture

```text
HTML / CSS / JavaScript
          |
  Tauri command bridge
          |
     Rust desktop host ----> PotPlayer
          |
   TypeScript IPC services ----> TMDB / WebDAV
          |
   Repository / scanner
          |
      Local SQLite
```

The host handles desktop integration and player dispatch. Services coordinate workflows, repositories own persistence, and scanner providers enumerate sources. The WebDAV playback gateway supports range requests and keeps upstream credentials out of the player-facing URL. See [architecture](docs/public/architecture.md).

| Directory | Responsibility |
|---|---|
| `prototype/` | Interface, artwork presentation and demonstration fixtures |
| `bridge/` | Frontend command bridge |
| `src-tauri/` | Desktop host, player adapter, permissions and migrations |
| `service/` | IPC, scanning, source configuration, metadata and playback workflows |
| `repository/` | Domain persistence and SQLite access |
| `scanner/` | Source providers, enumeration, matching and probing |
| `sidecar/` | Supplementary process integration source |
| `tests/` | Synthetic service, repository and browser tests |
| `tools/` | Selected verification utilities |
| `runtime/` | Upstream Node license notice; no executable is published |

The [file manifest](docs/release/public-file-manifest.md) lists individual reviewed source files. Internal engineering records are excluded. The application icons have [reproducible project-authored artwork](docs/public/icon-design.md).

## Engineering highlights

- A desktop IPC boundary separates native integration from service and persistence code (`bridge/`, `service/ipc_host.ts`).
- Versioned migrations and domain repositories support isolated SQLite tests (`repository/db.ts`, `src-tauri/migrations/`).
- Local/WebDAV providers share scanning and matching workflows (`scanner/`, `service/scan_service.ts`).
- Viewing state and albums are verified with synthetic persistent-database fixtures (`tests/personal-library.test.mjs`).
- Loopback WebDAV range playback is tested against an authenticated local fixture server (`tests/webdav-gateway.test.mjs`).
- Browser tests cover hierarchy, settings and cinema presentation (`tests/*.spec.ts`).

## AI / Jarvis

**Implemented:** the Jarvis rail uses deterministic local genre-affinity scoring from viewing progress and albums. It makes no language-model call.

**Experimental direction:** AI-assisted viewing is a product exploration, not a verified model-backed feature. There is no implemented DeepSeek/OpenAI API client or conversational Jarvis workflow.

**Planned:** an in-player AI companion is described in [ADR-0013](docs/public/adr-0013-ai-companion.md). Scene understanding, live commentary and model-generated recommendations are not implemented.

## Tests and verification

The release audit verified 44 Node tests, 12 Rust unit tests and the TypeScript check in the isolated source copy. All 57 distinct browser cases passed across two bounded segments in the working tree. The first segment hit a suite-wide deadline after 45 passes; the remaining 12 passed separately. This is not a claim that a single complete run passed.

With Node.js 24.x, Python 3, and development dependencies installed:

```powershell
npm ci
npx tsc --noEmit
New-Item -ItemType Directory -Force .rc-runtime | Out-Null
$testFiles = @(Get-ChildItem tests -Filter '*.test.mjs' | ForEach-Object { $_.FullName })
node --experimental-strip-types --experimental-sqlite --test --test-timeout=60000 --test-concurrency=2 $testFiles
npx playwright install chromium
npx playwright test 'tests/.*\.spec\.ts$' --workers=2 --global-timeout=300000
```

The TypeScript configuration checks the Playwright configuration and TypeScript tests; it does not type-check the entire service layer. Run Node and Playwright tests separately: the default Playwright discovery also matches Node `.test.mjs` files. Browser checks serve the UI through Python; they do not constitute native desktop end-to-end validation. Use isolated synthetic data rather than device-local application state.

## Local development

For a browser demonstration:

```powershell
python -m http.server 8765 --directory prototype
# Open http://127.0.0.1:8765
```

For desktop development, the source requires Windows, WebView2, Rust 1.90+, the Tauri 2 CLI and a compatible Node runtime. Node.js 24.21.0 was used for this audit. Set `LUMORA_NODE_BIN` to your own `node.exe` if needed. PotPlayer is installed separately. External sources and TMDB require your own configuration.

The isolated source copy passes the following Windows build checks with all 16 application icons present:

```powershell
cargo check --locked --offline --manifest-path src-tauri/Cargo.toml
cargo build --locked --offline --manifest-path src-tauri/Cargo.toml
cargo test --lib --locked --offline --manifest-path src-tauri/Cargo.toml
cargo build --release --locked --offline --manifest-path src-tauri/Cargo.toml
```

Offline commands require an existing dependency cache; on a new machine, omit `--offline` to fetch dependencies. Building is distinct from running the native application or producing an NSIS installer. No executable is included in this source repository.

## Project status

This source contains a working desktop architecture beyond the browser prototype. Public packaging is still under review. Internal identifiers retain `MyCinema` / `com.mycinema.app` to preserve current runtime behavior. Existing private acceptance scripts are not all portable or current and are not evidence of public-release readiness.

## Copyright / License

Copyright © 2026 [作者姓名]. All rights reserved. The author name remains a placeholder pending confirmation.

Public availability permits source inspection subject to applicable law and the hosting platform's terms; it does not grant a general license to copy, modify, redistribute or commercially use the original project. Third-party software and content retain their own rights. See [COPYRIGHT.md](COPYRIGHT.md).
