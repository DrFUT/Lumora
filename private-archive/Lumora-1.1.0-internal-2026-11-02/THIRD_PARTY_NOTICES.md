# Lumora 1.1.0 third-party notices

FORMAL 1.1.0 CANDIDATE NOTICE. Player shell component 0.0.7. This notice records third-party terms and does not itself grant first-party rights.

## Actual distributed engine

This candidate replaces the earlier GPL engine with a controlled shared-library build. The supplied engine libraries are adjacent in `player-p0/deps/mpv-dev/`. `native-runtime.json` records every actual DLL SHA-256 and its PE imports. There is no Vulkan Loader import in this engine closure; D3D11 is the selected video backend. No GPU driver or ICD is distributed.

- mpv commit e471496c56f0f49c133bd88b50aed62b845f1909, built with `gpl=false`; LGPL-2.1-or-later.
- FFmpeg commit 9a861e9687d30e657d59521817cad18405995983, shared libraries; actual runtime license LGPL version 2.1 or later. GPL, version3 and nonfree configure flags are disabled.
- libplacebo and FriBidi: LGPL-2.1-or-later. libass: ISC. FreeType: selected FreeType License. HarfBuzz, shaderc and shader dependencies, SPIRV-Cross, LLVM runtime and MinGW components retain their respective original notices.
- Accurate component pins, original license texts, attributions and static shader dependencies: `licenses/controlled-engine/NOTICE.txt`, SOURCE-MAP.json and accompanying files. The exact source/build materials are prepared as `Lumora-1.1.0-controlled-engine-source-materials.zip` (281701278 bytes, SHA-256 `60c9eea4960d5d15ee1df21378b8c59c7cf5e7db00b50b78f0ed1034904e5310`). The Release asset must be published together with the installer; upstream links alone are not treated as a substitute for required source delivery.

## Other included runtimes

- Official Node.js 22.22.2: `runtime/LICENSE` and `licenses/official-runtime-notices/node-LICENSE.txt`, including bundled static dependency notices. The binary and notice match the official Windows archive; source and official checksums are retained for release materials.
- CPython 3.14.0: `runtime/python/LICENSE.txt` and `licenses/official-runtime-notices/`, plus `licenses/runtime-additional-notices/`. All 46 included Python native files match official Python.org artifacts. Original PSF/Python, OpenSSL, SQLite, Expat, zlib-ng, libffi, liblzma, zstd and Tcl/Tk notices are retained. Python's statically included zlib-ng is distinct from Tcl's ordinary zlib1.dll.
- Microsoft runtime components retain the additional conditions in the official Python Windows binary LICENSE. They are not relicensed under LGPL. The applicable downstream terms and toolchain rights still require the distributor's final decision before public distribution.
- Rust libraries compiled into Lumora and Player: `licenses/Rust/`, including the seven recovered upstream package notices. MPL-covered crate source is retained in release source materials.
- WebView2 is a separately acquired Microsoft prerequisite. Windows OS libraries, graphics drivers, AList/OpenList servers, user media, TMDB content and PotPlayer are not included.

## Candidate release gates

The installed library mechanism does not enforce build-time hashes at runtime: interface-compatible modified libraries can be loaded. The technical mechanism and the recipient's actual legal permission are separate. The original first-party COPYRIGHT.md has not been changed. The narrowly scoped LGPL-use permission and Microsoft runtime downstream terms remain pending owner decisions. This candidate must not be described as an approved official release until those decisions, required source delivery and final remote verification are complete.
