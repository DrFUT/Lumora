# Lumora Cloud P1

This directory is an isolated Cloud API service. It does not import the desktop repository, open the desktop SQLite database, read media paths, or contain production credentials.

## Local start

```powershell
cd D:\MyCinema\cloud
$env:CLOUD_ENV = 'development'
$env:CLOUD_DB_PATH = "$pwd\.runtime\cloud-development.sqlite"
node server.mjs
```

`GET http://127.0.0.1:8787/healthz` is the liveness check. `GET /readyz` is the deployment-traceability check: it returns `version`, a `build` fingerprint (sha256 over the runtime sources), and a `checks` object (`database`, `cursor_key`, `tmdb`). A restart that lands on a different `build` value than the staged copy means the install did not take effect. Node does not load `.env` automatically here; set variables in the launching shell or use Node's `--env-file` option. `test` uses `:memory:` and the test email adapter; `production` rejects an implicit development/test database path, requires `CLOUD_TLS_TERMINATED=true`, a persistent cursor secret and a configured SMTP sender, and otherwise fails closed at startup.

### Personal authentication test on Windows

The API reads process environment variables directly; it does not load `.env` automatically. To run a personal test without SMTP, use a dedicated database and explicitly enable the in-memory local mailbox in a PowerShell window:

```powershell
cd D:\MyCinema\cloud
$env:CLOUD_ENV = 'development'
$env:CLOUD_HOST = '127.0.0.1'
$env:CLOUD_PORT = '8787'
$env:CLOUD_DB_PATH = "$pwd\.runtime\cloud-personal-test.sqlite"
$env:CLOUD_LOCAL_MAILBOX = 'true'
node server.mjs
```

In another PowerShell window, use the normal `/v1/auth/register`, `/v1/auth/email/verify`, `/v1/auth/login`, `/v1/auth/logout`, `/v1/auth/password/reset/request` and `/v1/auth/password/reset/confirm` routes. View the current verification/reset messages with `Invoke-RestMethod http://127.0.0.1:8787/__dev/mailbox`; the response contains active one-time codes, so keep it local and do not paste it into logs or support messages. `DELETE http://127.0.0.1:8787/__dev/mailbox` clears only the in-memory mailbox. The mailbox is not written to disk, is available only when `CLOUD_LOCAL_MAILBOX=true` and `CLOUD_ENV=development`, and startup rejects any host other than `127.0.0.1`; production and test environments reject the setting.

This mode uses the regular API and authentication code but does not deliver mail. It requires no SMTP credentials and does not provide a production token-reading route. The SQLite database persists across restarts at the configured path. To discard this test account later, stop the server, verify that `$env:CLOUD_DB_PATH` names the dedicated `cloud-personal-test.sqlite` file above, then remove that exact file (and its `-wal`/`-shm` sidecars only if present). Do not point this cleanup at any existing or shared database.

The local listener is never a production TLS endpoint. A production configuration must explicitly set `CLOUD_TLS_TERMINATED=true` to document that an approved TLS-terminating front end is present; otherwise startup fails closed.

## P1 vertical slice

The remote model is deliberately separate from `src-tauri/migrations`: `users`, `sessions`, `email_actions`, `watch_events`, `sync_changes`, and `idempotency_keys` are created by `migrations/001_initial.sql`. A watch event uses a client-stable opaque `id` (not `media_file_id`), a `work_ref` such as `tmdb:movie:157336`, optional `episode_ref`, event type, progress, completion, occurrence time, device label, and a server revision. The server derives `user_id` from the bearer session.

Writes use `Idempotency-Key`; replaying the same key and body returns the original DTO, while reusing it with a different body is rejected. Updates require `If-Match` (or `base_revision`) and return `revision_conflict` on stale data. Deletes are tombstones and are emitted through `sync_changes`. `GET /v1/sync?cursor=...&limit=...` returns an opaque, user-bound cursor and DTO version `1`.

### Sync pagination contract (DTO v1, additive)

| field | meaning |
| --- | --- |
| `next_cursor` | unchanged legacy field: present only when this page was full, `null` on the tail page |
| `end_cursor` | **always present**: the sequence this page consumed up to |
| `has_more` | explicit boolean, so clients never infer "was this the last page" from `items.length === limit` |
| `snapshot_through` | present only on the first page of a full replay (no cursor): the commit boundary of that snapshot |

`end_cursor` closes the gap where a full replay could not transition into incremental sync (the tail page used to hand back `next_cursor: null`). Client obligations: a full replay **replaces** the local mirror rather than appending to it; items are upserted idempotently in ascending `sequence` and tombstones are applied as deletions; the new mirror and the new cursor are committed only after every page succeeded. A snapshot is complete once `end_cursor >= snapshot_through`. `cursor_expired` (unknown signature / pruned range) means restart from a full replay; it is never a silent skip.

Example request after registering, verifying, and logging in with the test adapter:

```http
PUT /v1/sync/watch-events/event_1234
Authorization: Bearer <session>
Idempotency-Key: watch-create-001
Content-Type: application/json

{"work_ref":"tmdb:movie:157336","event_type":"progress","position_sec":120,"occurred_at":1761100000000,"device_id":"desktop-test"}
```

## Adapters and provider decisions

- API runtime: Node.js 24 built-in `http` and `node:sqlite` for isolated development/test data. A production relational adapter is intentionally not selected; PostgreSQL remains the ADR candidate and needs a separate migration/operations review.
- Authentication: the P1 boundary is a self-managed adapter with scrypt password hashes, hashed one-time email actions, expiring sessions, generic registration/reset responses, bearer authorization, and per-route IP rate limiting. It is testable without a hosted identity vendor. A hosted provider, desktop PKCE/device flow, MFA, refresh rotation and production data-region review remain open decisions.
- Mail: `TestEmailAdapter` captures synthetic actions for tests. `LocalMailboxEmailAdapter` is an explicitly enabled, development-only in-memory receiver; it reuses the mail template and never writes messages or codes to disk. `ProviderEmailAdapter` fails closed when selected without a provider. `SmtpEmailAdapter` resolves recipients from the active user row and is a dependency-free SMTP client (EHLO / STARTTLS / AUTH PLAIN / DATA, base64 MIME body) that **refuses a plaintext STARTTLS downgrade** instead of putting credentials on the wire; the password is read from the environment at send time and is never copied into the config object. Production refuses to start without `CLOUD_SMTP_HOST` + `CLOUD_SMTP_FROM`, and requires `CLOUD_SMTP_PASSWORD` whenever `CLOUD_SMTP_USER` is set. Real delivery to a real mailbox is **not** verified yet: that needs a provider account, a verified sending domain and DNS (SPF/DKIM) — see the blocker list.
- Secrets: this code never logs or stores a TMDB key; production secret-manager wiring is pending. `TMDB_API_KEY` is empty by default.

## TMDB proxy PoC

`/v1/tmdb/{resource}` permits only the tested movie/TV detail and search resource shapes and bounded query parameters. `/v1/tmdb/images/{size}/{path}` only accepts the fixed `image.tmdb.org` sizes and path character set. API JSON and image data have separate caches, rate keys, budgets, response-size limits, timeout handling and error responses. `TMDB_API_BASE` is pinned to exactly `https://api.themoviedb.org/3` (https, no userinfo, no port, no other hostname) so the proxy cannot be pointed at an arbitrary origin.

### Resolution mode (`TMDB_RESOLVE_MODE`)

- `system` (default): use the host resolver through `fetch`.
- `doh`: resolve the fixed hostname over DNS-over-HTTPS (JSON API, default `doh.pub` + `dns.alidns.com`) and connect to the resolved address with SNI, `Host` header and certificate identity all bound to `api.themoviedb.org`. Only the config-fixed hostname is ever resolved, so this is not an open resolver.

### Measured reachability from `ap-beijing` (2026-10-23, real host)

| path | result |
| --- | --- |
| system DNS (`api.themoviedb.org`) | poisoned: returns `31.13.112.9` / `199.16.156.40` / `2a03:2880:…:face:b00c::` (Facebook / Twitter / Facebook-IPv6 ranges) and rotates per query; `fetch` fails `ETIMEDOUT` (~260 ms) |
| DoH (`doh.pub`, `dns.alidns.com`) | also returns non-TMDB addresses (`103.214.168.106`, `128.242.240.180`) — the poisoning is upstream, not local resolver configuration |
| TCP/TLS to `api.themoviedb.org:443` | times out even with a pinned IP |
| generic 443 egress | works — `223.5.5.5:443` answers `404` in 22 ms, so the block is host-specific |
| `image.tmdb.org:443` | **works** — `/v1/tmdb/images/w500/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg` returns `200 image/jpeg`, 117,339 bytes |

Conclusion: the block is specific to the **API host**, not to TMDB as a whole; image proxying already works with no key. Metadata retrieval stays **BLOCKED** (`tmdb_not_configured` → HTTP 503; upstream failures surface as `tmdb_timeout` / `tmdb_unavailable`, never as fabricated data). Options (all need an owner decision): a proxy/relay on a reachable host plus a deliberate allow-list extension, a licensed in-region metadata provider, or accepting a metadata-free client. The desktop client currently makes no cloud calls at all, so none of these block the shipped product.


## Operations: retention, backup, rotation, capacity

`maintenance.mjs` is the single scheduled entry point: prune by retention watermark → online-consistent backup (`VACUUM INTO`) → verify (`PRAGMA integrity_check` + per-table counts) → rotation (`run-*`, keep `CLOUD_BACKUP_KEEP`) → heartbeat.

Exit codes: `0` ok, `1` failure, `3` capacity refusal (free space below `CLOUD_MIN_FREE_MB`, or database above `CLOUD_MAX_DB_MB`), `5` backup stale or never succeeded (`--check` only). The capacity gate runs **before** any backup, so a nearly-full disk never leaves a half-written artifact that looks like a backup. Heartbeats are written to `$CLOUD_DATA_DIR/ops/last-success.json` / `last-failure.json` (mode 0600), falling back into the backup directory if the data directory is unwritable.

**Retention budget.** Keeping `n` copies costs roughly `n × database size` on top of the live file. That is fine at megabytes and fatal at gigabytes, so every run computes `need_mb = ceil(db_mb) × (keep + 1)` and reports it in the heartbeat as `retention`. If the volume cannot hold the retention set the run logs and alerts `retention_budget_short` but still **takes today's backup** — refusing would be worse than warning, because the newest copy is the one you cannot recreate.

**Out-of-band freshness check.** `maintenance.mjs --check` reads the heartbeat, measures its age against `CLOUD_BACKUP_MAX_AGE_HOURS` (default 26) and re-evaluates capacity; it writes nothing to the database. It runs from its own hourly timer (`ops/lumora-maintenance-check.timer`) precisely because a heartbeat stored next to the data cannot report its own absence: if the volume or the whole host is gone, in-band state says nothing. A failed check surfaces as a failed systemd unit plus a `last-check.json` record, and via `CLOUD_ALERT_WEBHOOK` when one is configured.

**Rotation hygiene.** Only `run-*` directories are rotated. A directory without a `*.manifest.json` is treated as an interrupted run and is reported as `backups_incomplete` instead of being deleted, so a failed attempt leaves evidence rather than quietly disappearing. A run that starts within the same second as another gets a `-<pid>` suffix instead of merging into the existing directory.


A missing `CLOUD_DATA_DIR` (fresh install) no longer fails the unit: the capacity check walks up to the nearest existing ancestor instead of throwing `ENOENT` from `statfs`.

`ops/lumora-maintenance.service` and `.timer` run it daily at 03:17 (`Persistent=true`, 300 s randomized delay) under the same sandboxing as the API; `ops/lumora-maintenance-check.service` and `.timer` run the freshness check hourly at :07. Rolling backups are written to `/var/lib/lumora-cloud/backups/rolling`, deliberately **not** to `/var/backups/lumora-cloud`, which stays root-only: a compromised service account cannot delete or tamper with the root-held archival copies.

## Updater boundary

The implementation does not modify `src-tauri`, updater endpoints, signatures, release flow, version `1.0.0`, or installer artifacts. The current updater endpoint is still the placeholder in `src-tauri/tauri.conf.json`; production HTTPS and trust-root validation remain an updater-owned task. Compatibility verification is limited to source isolation: Cloud has no updater imports or calls, and its API/database/token formats are independent. Before any desktop integration, run the existing updater protocol and recovery suites in their isolated directories, then add a versioned Cloud Client contract test; do not make Cloud responsible for package distribution.

## Test command

```powershell
cd D:\MyCinema\cloud
node --test test/cloud.test.mjs
```

Always pass the explicit file path. `node --test test/` is misparsed as an entry module on Node 24 / Windows and reports `pass 0 fail 1`, which looks like a product regression but is a runner trap.

The suite uses only synthetic identities. It covers health/config boundaries, generic registration and one-time verification, logout, session expiry, password reset and session revocation, auth rate limits, development local-mailbox gating and message association, user isolation, idempotency, revision conflicts, pagination (`end_cursor`), tombstone durability, monotonic sequence across two instances on one database file, cursor continuity across restarts, cursor expiry, retention watermarking, backup + restore drill, proxy allowlists, cache/rate/budget controls, independent image failure, DoH failover and caching, SMTP recipient resolution and STARTTLS-downgrade refusal, the production mail gate, the maintenance capacity gate, first-install behaviour, and the out-of-band freshness check.

