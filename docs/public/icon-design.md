# Lumora application icons

The application icon is a project-authored geometric composition: two offset light arcs on a rounded midnight-blue tile, using muted indigo and soft cyan. It contains no text, filmstrip, camera, play symbol or third-party logo. Its palette follows Lumora's cinema interface.

All geometry, color, rasterization, PNG encoding and ICO/ICNS container assembly are defined in `tools/generate_lumora_icons.py`. This script was written for Lumora on 2026-10-16. It uses only Python's standard library, with no downloaded image, font, template, external image-generation service or third-party artwork input.

Reproduce all 16 application resources with:

```powershell
python tools/generate_lumora_icons.py
```

`icon.png` is a 512px preview. The other PNG files retain their named sizes, including the 50px StoreLogo. `icon.ico` contains 16, 24, 32, 48, 64, 128 and 256px PNG-backed Windows entries. `icon.icns` contains PNG-backed 16–1024px representations. Windows Cargo checks/builds validate Windows integration; they do not validate macOS application packaging.

The existing five `bundle.icon` references and Windows NSIS target remain intact. The Square/Store assets are retained for resource completeness even though the current NSIS configuration does not explicitly consume them.

These newly authored assets are original Lumora project materials, governed by `COPYRIGHT.md`, with no open-source license grant. Their provenance statement applies only to these generated application files, not to remote artwork, posters, fonts or other third-party content. Earlier icons of unconfirmed origin have been replaced and are not included in the public file set.
