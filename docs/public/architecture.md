# Lumora Architecture

## Runtime flow

```text
HTML/CSS/JavaScript UI
        |
        v
Tauri command bridge <----> Rust host
        |                       |
        +---------- IPC --------+
                    |
             TypeScript services
               /      |       \
        repository  scanner  integrations
               |
          SQLite database
```

The user interface lives in `prototype/`. `bridge/` wraps the frontend command boundary. Tauri commands in `src-tauri/src/lib.rs` forward validated operations to the TypeScript IPC host in `service/ipc_host.ts`. Service modules coordinate workflows. `repository/` contains domain-oriented SQLite access, with schema changes in `src-tauri/migrations/`. `scanner/` implements source providers and local media discovery.

## Media source and metadata flow

Local and WebDAV sources are configured separately from their libraries. A scan service reads source capabilities through provider adapters, enumerates media paths, and updates the local catalog. Work matching and external metadata lookup are separate operations. The TMDB integration receives its key from the user's local secret store and projects upstream responses into application metadata. The project does not include a shared API credential.

The catalog also exposes a deterministic local recommendation rail based on genre overlap with viewing progress and personal albums. It does not call a generative model. A distinct in-player AI companion exists as a future architectural proposal only.

## Playback flow

The Rust desktop host resolves playable locations and dispatches playback through the `PlayerAdapter` abstraction. The current adapter launches the user's installed PotPlayer. Local file URLs are decoded for Windows paths. WebDAV media is relayed through a random-token loopback HTTP gateway that supports range requests and restricts redirects to the configured origin. It does not place source credentials in the player-facing URL.

## State and boundaries

The SQLite database stores the user's catalog, settings, and playback state locally. Credentials belong in the device-local secret store. Media files remain at their configured locations. Temporary test databases must be isolated from the user's application data. External artwork and metadata remain subject to the provider's terms and rights.

This overview describes source-level boundaries and does not certify a production release build. Public build and verification commands remain subject to the release checklist.
