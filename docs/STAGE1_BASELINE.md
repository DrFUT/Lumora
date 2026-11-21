# Stage 1 baseline — Lumora 1.1.3

Date: 2026-11-21 (Asia/Shanghai)

The release Worktree is `D:\MyCinema.worktrees\lumora-1.1.3` on branch `feature/lumora-1.1.3`, created from the verified remote `v1.1.2-rc2` commit `ee08599b3c391904a24406b6d81e6ec0cb70338b`. The main workspace and sibling Worktrees were not merged or cleaned.

`node tools/release_preflight.mjs --channel stable` passed with:

```json
{"version":"1.1.3","channel":"stable","endpoint":"https://raw.githubusercontent.com/DrFUT/Lumora-Releases/main/stable/latest.json","versions":{"package":"1.1.3","tauri":"1.1.3","cargo":"1.1.3","manifest":"1.1.3"},"head":"ee08599b3c391904a24406b6d81e6ec0cb70338b","gitStatus":"## feature/lumora-1.1.3"}
```

`node --test tools/release_preflight.test.mjs` passed 2/2. The test also rejects version drift and the old placeholder endpoint.

The first attempt to fetch the tag over Git HTTPS failed because the current environment could not connect to `github.com:443`. The commit object and remote tag had already been independently observed during Stage 0, so a local tag was created only because the tag name was absent; no existing tag was overwritten.

The Worktree is now intentionally dirty with only the 1.1.3 preflight/configuration edits. No installer has been built or published at this stage.
