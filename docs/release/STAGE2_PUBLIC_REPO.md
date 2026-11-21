# Stage 2 public repository record

Date: 2026-11-21

`DrFUT/Lumora-Releases` was created as a public repository and initialized from the reviewed allowlist only. The initial tree contains `README.md` and `stable/latest.json`; no product source, private history, development tags, database, debug symbol, cache, or key material was copied.

Local audit:

```text
node tools/public_release_audit.mjs release/public-repo
{"files":2,"manifests":["stable/latest.json"]}
```

The private source repository remains `DrFUT/Lumora`. The release repository has no source history and is used only for public release metadata and GitHub Release assets.

Remote tree verification used `gh api repos/DrFUT/Lumora-Releases/git/trees/main?recursive=1` and returned only the `README.md`, `stable/` directory, and `stable/latest.json` release metadata paths. The local RC reservation/overlay is retained for the next prerelease push; its remote push was blocked by a transient Git HTTPS connection reset and is recorded as deferred.
