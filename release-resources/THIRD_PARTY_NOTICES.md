# Lumora 1.1.1 third-party notices

Private Windows x64 distribution. Lumora original code and assets retain their existing rights; no first-party relicensing is performed by this release.

## Native playback engine

The in-process engine dynamically loads the unchanged controlled LGPL shared-library suite in player-p0/deps/mpv-dev. native-runtime.json records actual DLL hashes and imports. No Player.exe, Python runtime, GPU driver or Vulkan Loader is included.

mpv e471496c56f0f49c133bd88b50aed62b845f1909 and FFmpeg 9a861e9687d30e657d59521817cad18405995983 use LGPL-2.1-or-later builds with GPL, version3 and nonfree disabled. Original notices, exact component/source pins and dependency terms are retained in licenses/controlled-engine, including libplacebo, FriBidi, libass, FreeType, HarfBuzz, shaderc, SPIRV components and LLVM/MinGW runtimes.

The same Release supplies controlled-lgpl-engine-source-materials.zip (281701278 bytes; SHA-256 60c9eea4960d5d15ee1df21378b8c59c7cf5e7db00b50b78f0ed1034904e5310), unchanged corresponding engine source and build materials from private 1.1.0.

## Host and service runtime

Node.js 22.22.2 notices are in runtime/LICENSE and licenses/node-LICENSE.txt. Rust dependency license texts are in licenses/Rust; rust-notice-provenance.json identifies inspected exact registry package versions. Covered MPL package source archives are delivered separately with this Release. The application source at the Release tag contains the original modifications and Cargo.lock. Third-party license texts retain their original terms.

WebView2 and Windows OS components remain separately installed prerequisites. User videos, accounts, API credentials, databases and remote services are not redistributed. Explicit PotPlayer compatibility requires a separate user-installed player; the default Lumora playback path uses libmpv within Lumora itself.
