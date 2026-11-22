# Lumora Stable updater diagnostic — 2026-11-21

## Root cause

The real installed 1.1.3 WebView2 process returned:

```text
更新器初始化失败：Updater does not have any endpoints set.
```

The failure occurred in `tauri-plugin-updater 2.10.1` during `UpdaterBuilder::build()`, before any Stable Manifest request, platform selection, SHA-256 check, or signature verification. The app's configured `plugins.updater.endpoints` was not present in the manually created runtime builder state.

## Fix

`updater_check()` now explicitly injects the Stable endpoint into the Tauri updater builder:

`https://raw.githubusercontent.com/DrFUT/Lumora-Releases/main/stable/latest.json`

Debug builds may still override it with `LUMORA_UPDATE_ENDPOINT`. Release builds always use the fixed Stable endpoint. This keeps the public source of updates explicit and does not disable signature or SHA-256 validation.

Updater errors now preserve the nested error chain and classify failures as endpoint, config, network, HTTP, manifest, version, signature, download, SHA-256, install, or other. The frontend logs the safe diagnostic and shows the categorized detail without exposing credential-like values.

## Evidence

- Before fix, real WebView2 IPC returned `Updater does not have any endpoints set.`.
- After fix, a rebuilt diagnostic binary reached the real HTTPS request and returned:

  ```text
  更新操作失败 [network]：error sending request for url (https://raw.githubusercontent.com/DrFUT/Lumora-Releases/main/stable/latest.json) -> client error (Connect) -> 远程主机强迫关闭了一个现有的连接。 (os error 10054)
  ```

- PowerShell in the same environment returned HTTP 200 for the Manifest URL, so the remaining failure is specific to the Rust/reqwest process network path or its proxy/TLS environment. No Manifest, public key, signature, or SHA-256 defect was observed in this diagnostic.

## Verification

- Rust updater tests: 8/8 passed.
- Updater Playwright tests: 2/2 passed.
- Release protocol/public-tree tests: 10/10 passed.
- Rebuilt isolated diagnostic binary: endpoint initialization fixed; real network error surfaced with category and OS cause.
- Stable v1.1.3 GitHub Release and assets were not modified. No 1.1.3.1 was created or published.

Production acceptance remains PARTIAL until the Rust process can complete the HTTPS request in the target user's network environment. The app still starts normally when update checking fails.

## Rust/reqwest network compatibility follow-up

An isolated `reqwest 0.13.4` diagnostic was run against the Stable Manifest, GitHub API, Release page, and installer response headers with default direct transport, `no_proxy`, and an explicit `http://127.0.0.1:7897` proxy.

- Default direct transport: Stable Manifest intermittently returned `os error 10054` or timeout; repeated API/Manifest requests and some Release HEAD requests succeeded with HTTP/2.
- `no_proxy`: same behavior as default direct transport.
- Explicit local proxy: all probes failed with `os error 10061` because the configured local port was not listening at diagnostic time.
- Environment variables `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, and `NO_PROXY` were unset. WinHTTP reported direct access. .NET/PowerShell exposed a default proxy summary at `127.0.0.1:7897`, but that proxy was not reachable from the Rust diagnostic.
- IPv6 TCP connectivity to the resolved GitHub address failed while PowerShell HTTP remained usable; the Rust error was therefore classified as transient network/connectivity, not Manifest or signature failure.

The product fix adds three bounded retries for connect, timeout, request, IO, and updater network errors, with 400 ms and 800 ms backoff. Non-transient errors (endpoint, HTTP/status, Manifest, version, signature, SHA-256, and install errors) are not retried. No certificate validation, Minisign validation, SHA-256 validation, endpoint, or release asset was changed.

The diagnostic program and raw output are retained under the ignored `.rc-runtime/reqwest-diagnostic/` directory; it contains no credentials or tokens.
