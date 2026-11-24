# Lumora-Releases maintenance

`DrFUT/Lumora-Releases` is a public release index. It must never contain product source, private development history, user data, databases, runtime caches, debug symbols, or signing key material.

The private `DrFUT/Lumora` repository builds the Windows NSIS installer. A release pipeline computes the installer SHA-256, creates a detached Tauri/Minisign signature with a protected key, and writes a channel manifest. The public repository stores only reviewed Markdown/JSON metadata. The installer and `.sig` are immutable GitHub Release assets; an existing release tag or asset is never silently replaced.

Stable 1.1.4 uses `tools/build_release_1_1_4.mjs`, `tools/sign_release_1_1_4.mjs`, `tools/generate_release_manifest.mjs`, and `tools/release_preflight.mjs`. These commands are pinned to v1.1.4 for this release; historical v1.1.3 tooling and records are retained unchanged. Set `LUMORA_UPDATER_SIGNING_KEY_PATH` in the release process to the protected local key path; do not store that personal path in the repository.

Stable clients use `stable/latest.json`; release candidate clients use `rc/latest.json`. A channel pointer is updated only after its GitHub Release assets have been uploaded and downloaded again for size and SHA-256 verification.

Run the private repository audit before every push:

```powershell
node tools/public_release_audit.mjs release/public-repo
```

The signing key stays outside Git and is supplied to the release command through a protected path. Logs may contain version, path, size, and hash evidence, but never key contents or access-bearing URLs.
