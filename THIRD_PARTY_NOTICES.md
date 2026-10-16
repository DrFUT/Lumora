# Third-Party Notices

Lumora's original source and original assets are All Rights Reserved. No open-source license is granted for them. Third-party works retain their respective licenses; `COPYRIGHT.md` does not override those licenses.

## Referenced software

| Resource | Source | License / terms | Redistribution basis | Notes |
|---|---|---|---|---|
| Tauri 2.12.0, tauri-build 2.7.0, tauri-plugin-log 2.10.0 | [Tauri](https://github.com/tauri-apps), registry references pinned in `src-tauri/Cargo.lock` | Apache-2.0 OR MIT, as declared by these packages | Upstream grants apply to dependency code; this repository publishes references, not vendored crate source | These licenses do not license Lumora's own code |
| Other Rust crates | crates.io package references in `src-tauri/Cargo.lock` | Individual package terms, including MIT, Apache-2.0, BSD, MPL-2.0, Zlib and Unicode expressions | Dependencies remain separately licensed; no copied crate sources are included | Windows metadata resolves 249 third-party packages plus the first-party app; non-Windows graph not fully audited |
| Playwright, TypeScript and related npm tooling | [Playwright](https://github.com/microsoft/playwright), [TypeScript](https://github.com/microsoft/TypeScript), registry references in `package-lock.json` | 26 dependency entries: 24 Apache-2.0, 2 MIT | Upstream dependency licenses; only manifests and lockfile are published, not `node_modules` | Per-package identifiers remain in the lockfile |
| Node.js license and bundled-component notices | [Node.js](https://github.com/nodejs/node), retained upstream `runtime/LICENSE` | Node.js MIT plus the component terms reproduced in that file | Preserve the original upstream notices and applicable license conditions | No Node executable or bundled dependency source is published; acquire a compatible runtime separately |

The resolved Windows dependency graph includes MPL-2.0 packages: `cssparser` 0.37.0, `cssparser-macros` 0.7.1, `dtoa-short` 0.3.5, `option-ext` 0.2.0 and `selectors` 0.38.0. This source repository references dependencies through manifests and lockfiles rather than copying those crates' sources. Any future executable distribution must separately satisfy the applicable notice and covered-source requirements; this document is not binary-distribution clearance. Other license expressions include MIT, Apache-2.0, BSD, Zlib and Unicode terms. Non-Windows dependency resolution was not completed in the offline audit.

## External applications, services and content

| Resource / integration | Source | License / terms | Redistribution basis | Notes |
|---|---|---|---|---|
| TMDB API, metadata and remote artwork | [TMDB](https://www.themoviedb.org/terms-of-use) | TMDB API/content terms and respective artwork rights | No artwork files or API credentials are redistributed here; a URL reference grants no image-copying rights | This product uses the TMDB API but is not endorsed or certified by TMDB. Verify current attribution requirements before distribution |
| PotPlayer integration | [PotPlayer](https://potplayer.daum.net/) | Upstream proprietary software terms | Player is installed separately; no binary is redistributed | No PotPlayer license is granted by this repository |
| WebView2 integration | [Microsoft WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) | Microsoft's applicable runtime terms | Runtime is acquired separately; no runtime is redistributed | Windows desktop prerequisite |
| WebDAV / OpenList compatibility | WebDAV protocol and user-provided compatible endpoints | Endpoint software/content terms remain applicable | Integration code only; no OpenList server source, account or media is redistributed | Not an OpenList account-login client |
| Remote demonstration images | [Picsum](https://picsum.photos/) and TMDB image URLs referenced by the UI | Respective image-owner and service terms | No downloaded image files or personal-library screenshots are included | References do not authorize copying remote artwork; no ownership is claimed |

## Application artwork

The current `src-tauri/icons/` resources are newly authored project artwork, not third-party assets, and are therefore not listed as third-party resources above. Their reproducible geometric source and provenance are documented in [icon-design.md](docs/public/icon-design.md); their rights are stated in [COPYRIGHT.md](COPYRIGHT.md). Earlier icons of unconfirmed origin are excluded and are not covered by this new provenance statement.

Preserve upstream license texts and attribution when redistributing third-party software. This is a source-publication summary of the inspected dependency references, not a legal opinion or a complete release-binary bill of materials.
