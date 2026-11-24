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

## Isolated Windows WebView2 acceptance — 2026-11-24

### Scope and artifact

- Source baseline: `c8e2f47d3884a7a117ddb59440689d93133ccb7f` (`feature/lumora-1.1.3`); worktree was clean before this acceptance run.
- Built an internal-only NSIS diagnostic package from that source using `.rc-runtime/netdiag/tauri.netdiag.conf.json`. Its app identifier is `com.lumora.networkdiagnostic`, its display name is `Lumora Network Diagnostic`, and its package version remains `1.1.3` so the current-version comparison can be exercised. The Stable endpoint and public updater key are inherited unchanged. This package was not uploaded or registered as a public release.
- Installer: `.rc-runtime/netdiag/cargo-target/release/bundle/nsis/Lumora Network Diagnostic_1.1.3_x64-setup.exe`, 40,030,471 bytes, SHA-256 `91a7c22d7b72aa620d05ffb09e0cdac3eb66ad32e30ca9bc235de5c9a4caa320`.
- Detached updater signature file SHA-256: `f1c7171ba3256c4c1c9e65062720a68dd80e332f2867e8dce587f5fcb2375435`. The package was produced with updater signing enabled; this records the signature file fingerprint and does not claim an Authenticode publisher signature.
- Installed under the ignored diagnostic directory with independent app data at `.rc-runtime/netdiag/install/user-data` and a separate WebView2 profile. The installed app reported version `1.1.3` through its Tauri IPC. The production Lumora uninstall registration remained at `1.1.2` and its existing install path throughout the run.

### Real WebView2 requests

The installed Windows application was started with Evergreen WebView2 and a local CDP connection. Ten sequential calls invoked the installed Rust `updater_check` command against the production Stable endpoint; each attempt used the product's configured retry policy. None received a Manifest response.

| Attempt | Duration (ms) | Result |
|---:|---:|---|
| 1 | 12,430 | `network`, operation timed out |
| 2 | 3,005 | `network`, WinSock 10054 |
| 3 | 3,998 | `network`, WinSock 10054 |
| 4 | 2,887 | `network`, WinSock 10054 |
| 5 | 2,953 | `network`, WinSock 10054 |
| 6 | 2,982 | `network`, WinSock 10054 |
| 7 | 3,027 | `network`, WinSock 10054 |
| 8 | 3,000 | `network`, WinSock 10054 |
| 9 | 2,965 | `network`, WinSock 10054 |
| 10 | 2,975 | `network`, WinSock 10054 |

Stable Manifest success rate in WebView2 was **0/10**. Mean elapsed time was **4,022 ms** and the maximum was **12,430 ms**. Error counts were **9 × 10054** and **1 × timeout**. The Settings page manual check showed “当前版本 1.1.3” and surfaced the real categorized error: `network` with the nested 10054 cause. Because every request failed, the live app could not confirm “already up to date” from the remote Manifest.

### Matched reqwest and system comparison

An isolated Rust probe used reqwest **0.12.28**, the same version and Rustls/webpki-root feature family resolved by this application, HTTPS-only mode, and 10-second connect/request timeouts. It resolved `raw.githubusercontent.com` to four IPv4 and four IPv6 addresses. No upper- or lower-case `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, or `NO_PROXY` variables were set. The probe also failed **0/10**: all ten attempts returned nested `Connect` / WinSock 10054 errors; mean was **689 ms**, maximum **1,602 ms**. The failure category and OS cause agree with the installed WebView2/Rust updater; request timings differ because the app makes bounded retries within each IPC call.

Immediately after the Rust probe, PowerShell/.NET fetched the same Stable Manifest successfully: **HTTP 200**, **2,217 ms**, 885 bytes, JSON version `1.1.3`. The Manifest-only protocol check validated its SemVer, platform URL and signed-version binding. This confirms a client/network-path difference in the same Windows environment; it does not establish a Rust TLS trust failure or a faulty Stable Manifest. No certificate verification was disabled.

The existing `.rc-runtime/remote-verify/Lumora_1.1.3_x64-setup.exe` cache does not match the SHA-256 in that cached Manifest (actual `f2888dbacd9c28d4d360dd5ffda3c006407a6c83e9ab0752adeb27a13b78028a`, expected `00c756dd801568b34805791c24fdb987204d6ebfe3d9736258ae2c17e27d52c7`). It was not used as the diagnostic installer and was not changed. To avoid another full-size package download, no package-bound check was claimed from that stale/mismatched local copy. The internal diagnostic installer has its own recorded fingerprint above.

### Isolation, recovery test, and regression checks

- Before/after snapshots covered **1,171** files under the existing production app-data locations and known local release/installer archive locations. Path, byte length, and SHA-256 comparisons found **zero changed or missing files**. The production `Lumora` uninstall entry still pointed to the prior 1.1.2 installation. The diagnostic run created only its independent `lumora.db` and `jarvis.db` under the dedicated diagnostic data root.
- A process-scoped temporary network block and subsequent recovery test were **not run**: this Windows session is not elevated, so a narrowly scoped outbound firewall rule could not be safely installed and removed. No system-wide adapter/proxy changes were made. A separate post-restoration success therefore remains unverified.
- Rust updater tests: **9 passed, 0 failed**.
- Updater Playwright tests: **2 passed** when run serially. A parallel run initially failed both cases while the settings menu remained hidden; serial rerun passed both.
- Stable protocol metadata check: passed. An attempt to bind the cached local installer bytes to the Manifest correctly failed on its SHA-256 mismatch noted above. The updater's cryptographic verification path was not bypassed.
- The first attempt to run the protocol script omitted its required Manifest path; the corrected Manifest-only invocation passed. These were diagnostic-command issues and did not modify product code or release artifacts.

### Result

- **NETWORK VALIDATION: PARTIAL** — stable Manifest is reachable via PowerShell, but the product-matched reqwest client failed 10/10 with 10054 and the app failed 10/10 (nine 10054, one timeout). Process-scoped outage/recovery is unverified.
- **WEBVIEW2 VALIDATION: PARTIAL** — the isolated real app started, reported the expected version, executed ten actual updater IPC checks, and displayed the categorized underlying error. A successful Manifest response, remote “already latest” state, and post-outage recovery could not be demonstrated.
- **CODE FIX: PASS (regression scope)** — 9 Rust updater tests and 2 serial Playwright updater tests pass; the app retries transient network errors and surfaces the actual categorized failure. **The environment-specific network issue remains unresolved.**
- No Stable endpoint, public key, TLS validation, signature verification, SHA-256 check, GitHub Release, Stable Manifest, published installer, production database, or production install registration was modified. No formal `1.1.3.1` was created.

Raw per-attempt WebView2 and reqwest evidence, installer, and before/after fingerprints remain under the ignored `.rc-runtime/netdiag/` directory for internal review; none are release assets.

## Windows network stack Stage 2 — 2026-11-24

This section supersedes the earlier preliminary note that the user proxy could not be reached. The proxy listener and process-level connection behavior were rechecked during this stage; the result depends on whether the client discovers the Windows user proxy.

### Windows proxy discovery

- HKCU WinINet `ProxyEnable` is **1** and the configured static proxy is **127.0.0.1:7897**. The URL was normalized before recording; no username, password, token, or other credential was found or emitted.
- `Connections\DefaultConnectionSettings` flags are `3`: proxy enabled, with neither PAC URL nor auto-detect bits set. `AutoConfigURL` is absent. This is a static per-user WinINet proxy, not PAC/WPAD discovery.
- WinHTTP remains **Direct access (no proxy server)**. The eight standard upper/lowercase proxy environment variables are unset.
- .NET 10 `HttpClient.DefaultProxy` is `System.Net.Http.HttpWindowsProxy`; `GetProxy(StableUri)` returns `http://127.0.0.1:7897`, and `IsBypassed` is false. Five default `HttpClient` requests all returned HTTP 200. Five `HttpClientHandler.UseProxy=false` direct requests all timed out at 10 seconds.
- At test time `127.0.0.1:7897` was listening and accepting established connections. The listener process was identified as `verge-mihomo.exe`. No proxy setting or process was changed.

### Rust dependency and request-path findings

The updater's HTTP stack is **reqwest 0.13.4**, used by `tauri-plugin-updater 2.10.1`; application/library code separately resolves reqwest 0.12.28. Earlier Stage 1 comparisons of 0.12.28 therefore did not exactly match the updater client. Cargo's actual feature tree showed the updater's 0.13.4 had `default-features = false` and only its Rustls backend enabled; `system-proxy` was absent. Without that feature, the client used direct connections even though the same user's WinINet configuration routes .NET through the local proxy.

On the same Stable Manifest URL, reqwest 0.13.4 with default updater-like Rustls settings and **no** system-proxy feature failed **5/5** with WinSock 10054 (mean about **750 ms**). .NET's default proxy path succeeded **5/5**, HTTP/1.1, at **1,084–2,398 ms** (mean about **1,684 ms**); direct .NET failed **5/5** at the 10-second timeout. This reproduces the path split without relying on a browser result.

DNS results were the same in Rust's resolver: four IPv4 and four IPv6 addresses for `raw.githubusercontent.com`. The .NET socket event stream confirmed each successful default request first connected to the IPv6-mapped loopback address for `127.0.0.1`, then performed TLS for the target hostname. Rust direct errors were reported at connect with 10054, before an HTTP status was received. No TLS protocol was negotiated on those failed direct attempts, so 10054 alone does **not** establish a Rust TLS incompatibility.

With an explicitly configured proxy, updater-version reqwest 0.13.4/Rustls received HTTP 200 and the expected `1.1.3` Manifest in **5/5** requests; `remote_addr` was `127.0.0.1:7897`. Rebuilding the same probe with only the reqwest `system-proxy` feature enabled also succeeded **5/5** in its default mode, while explicitly forcing direct mode continued to fail **5/5** with 10054. This isolates the effective variable to Windows system-proxy discovery/routing. The probe kept HTTPS certificate validation enabled throughout.

### Controlled comparisons

All entries below used the identical URL, Rust 0.13.4, sequential requests, and the same process environment. Each listed run had five attempts.

| Single variable | Route | Result |
|---|---|---|
| Baseline Rustls, system proxy feature off | direct | 0/5; all 10054 |
| Same Rustls client with the proxy resolved by .NET | proxy | 5/5 HTTP 200 |
| Rustls with system-proxy feature on | Windows default | 5/5 HTTP 200, HTTP/1.1 |
| System-proxy feature on, forced direct | direct | 0/5; all 10054 |
| TLS capped at TLS 1.2, no system-proxy feature | direct | 0/5; all 10054 |
| Native-TLS backend, no system-proxy feature | direct | 0/5; all 10054 |
| Native-TLS backend with explicit proxy | proxy | 5/5 HTTP 200 |
| User-Agent changed, no system-proxy feature | direct | 1/5 HTTP 200, 4/5 10054 |
| `Accept: application/json`, no system-proxy feature | direct | 0/5; all 10054 |
| HTTP/1.1 only, system-proxy feature on and forced direct | direct | 0/5; all 10054 |
| HTTP/2 prior knowledge, system-proxy feature on and forced direct | direct | 0/5; four 10054, one timeout |
| HTTP/2 through discovered proxy | proxy | 5/5 HTTP 200, HTTP/2 |

The one incidental success during the changed-User-Agent direct run was not repeatable; the default User-Agent also passed reliably when routed through the proxy. Request headers, TLS version, TLS backend, and HTTP protocol do not account for the repeatable 5/5 versus 0/5 difference. The .NET `HandshakeStop` event reported protocol enum `12288` (TLS 1.2) on successful calls; the proxied Rust test confirms normal certificate-validated HTTPS, while its TLS info API does not expose the peer certificate when tunneling through the proxy. No MITM or certificate substitution finding is made.

### Product change and actual updater validation

`src-tauri/Cargo.toml` now directly enables the **`system-proxy` feature on the exact `reqwest` 0.13.4 package** pulled in by Tauri Updater. This feature adds Windows system-proxy discovery without changing the Stable endpoint, updater/plugin architecture, TLS backend, root verification, Minisign signature checks, or SHA-256 checks. Cargo.lock records its Windows registry support dependency. No environment variable, proxy address, credential, or fallback URL is hardcoded in product code.

The feature-fixed source built into a separately identified, internally signed diagnostic NSIS package (`com.lumora.networkstage2`, version 1.1.3), installed with separate app-data and WebView2 profile directories. Installer size was **40,035,492 bytes**, SHA-256 `5f2fa12fb8d7f5af92f5675317efe8bd74cc921d665ef3a242371912259d9ecd`; detached updater signature file SHA-256 was `3b5999677e32c19100ae4a30b4be174b42375efe8742f8208b5081a9132204ff`. The installed real WebView2 app invoked the actual Tauri `updater_check` command against the production Stable endpoint **10/10 times successfully**. Each call returned `ok: true`, `data: null` (no update available); elapsed time was **1,127–2,179 ms**, mean **1,558 ms**. Settings displayed **“当前已是最新版本。”** The installer remains under ignored `.rc-runtime/network-stage2-app/`; it was not uploaded or registered as a release.

Updater Rust tests after enabling the feature: **9 passed, 0 failed**. The focused updater Playwright suite: **2 passed, 0 failed** (serial run). The feature-fixed NSIS build and install completed successfully. These findings validate the minimal fix in this Windows user environment; they do not claim behavior for PAC/WPAD setups, authenticated remote proxies, or every Windows proxy implementation.

### Stage 2 assessment

- **Root cause: CONFIRMED for the observed environment.** .NET honors static WinINet proxy `127.0.0.1:7897`; the updater's reqwest 0.13.4 lacked `system-proxy`, went direct, and received 10054. Explicitly using the same proxy or enabling its system-proxy discovery restored successful manifest checks, and the actual isolated WebView2 updater then passed 10/10.
- **Minimum product fix: APPLIED** in `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`; no Rust application logic needed modification.
- **CODE FIX: PASS** — actual feature-fixed package builds, updater unit tests pass 9/9, updater Playwright tests pass 2/2, and a real installed WebView2 client recognizes the current Stable version in 10/10 attempts.
- **NETWORK VALIDATION: PASS (this host/configuration)** — controlled system-proxy reqwest checks pass 5/5; direct path contrast is repeatable. System network settings were only read, never modified.
- **WEBVIEW2 VALIDATION: PASS (isolated current-version checks)** — the signed diagnostic app's actual updater IPC succeeds 10/10 and the Settings UI reports current. Download/install of a future update and other proxy/PAC environments remain outside this stage.

Raw .NET event traces, proxy-safe environment summary, Rust per-attempt JSONL, isolated build, package and WebView2 check evidence are retained under the ignored `.rc-runtime/network-stage2/` and `.rc-runtime/network-stage2-app/` directories. The pre-existing uncommitted report content above this section was preserved and extended in place.
