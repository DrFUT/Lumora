# Integration Stage B — Jarvis migration

Migrated 29 Jarvis-owned files from committed 695af07, not from uncommitted output. Source hashes: integration-evidence/migration-sources.json. Assistant/Core, SSE provider/cancellation/recovery, SQLite conversations/tasks/settings, DPAPI credentials, six-state Companion, Registry/confirmation/context are preserved. No API keys, user DB or old output copied.

Read-only media_library_query added to existing published service. Adapter/aggregation are extended rather than replaced, retaining latest stills/library search/Cloud/source verification/history. Published Rust PlayerManager/Cinema/launcher/updater unchanged. Phase B intentionally reports playback mutations unavailable until official adapter Phase C. UI/lifecycle composition completes in D.

Tests: original module imports observed RED before migration; Jarvis Node22 then full Node92 PASS. Rust86 PASS /26 ignored, no failures. One migration Cargo edit matched an existing comment; fixed insertion at exact section header before successful build, no dependency downgrade. Baseline Node70 PASS. Evidence logs retained.
