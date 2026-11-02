# Rights-owner decision: draft, not in force

## Minimal concrete question

May the release work add an explicit GPL-3.0-or-later grant for the three exact first-party Python files below (including their source distribution and future recipient copying, modification, redistribution and commercial use permitted by that license), with a specific exception to the existing All Rights Reserved statement for those files? Please confirm that you hold or control the necessary rights in those contributions and supply the copyright-holder name to replace `[author name]`.

| File | Bytes | SHA-256 |
|---|---:|---|
| `player-p1/host/tauri-window/interactive-engine.py` | 9718 | `ec2c0a737202d25e883d5c79ee50a802f3be7894c175c801316714978029ada8` |
| `player-p1/host/tauri-window/mpv_event_helper.py` | 15607 | `88ea5a725eadc43e8f882629442c81c4b23ed15cf5073067816a624ea149be0d` |
| `player-p1/host/tauri-window/track_selection.py` | 795 | `0d93bc4733af16bbe63382e20746d606903ab708f80715a402e68ca15dc18a03` |

A concise owner response can be: "I control the necessary first-party rights and authorize GPL-3.0-or-later for the three files in this hash inventory, overriding All Rights Reserved for them. Copyright holder: <name>." This is a proposed authorization wording, not a request to grant rights in third-party libmpv or FFmpeg. No reply, elapsed time, or general permission to build/release is treated as relicensing authorization.

If approved, implementation should retain attribution, add a clear file-level GPL-3.0-or-later notice and full GPLv3 text, name these paths in the top-level copyright exception, and remove any contradictory restrictions for GPL-covered recipients. Rights to unrelated original icons, media and application files are not silently changed. A reviewer must still assess whether the Player shell / bridge coupling creates a larger combined work. If that assessment requires additional first-party code to be GPL-covered, return the exact extra-file grant for an explicit decision; this narrow approval cannot authorize unspecified code.

Possible draft exception, usable only after authorization:

> The All Rights Reserved restrictions in this document do not apply to the first-party files player-p1/host/tauri-window/{interactive-engine.py,mpv_event_helper.py,track_selection.py}. Those files are licensed under the GNU General Public License, version 3 or (at your option) any later version. See their notices and the accompanying GPLv3 text. Third-party components retain their own licenses. All other original material retains its stated terms, subject to any scope required by applicable third-party licenses.

Do not add this text to the release while authorization is pending. The placeholder in current COPYRIGHT.md is an attribution/ownership fact to resolve, not proof that ownership is absent.

## If the owner declines

A controlled, audited LGPL-compatible libmpv plus compatible FFmpeg/dependencies build can remove the immediate GPL-helper conflict without changing the business application license, subject to the actual LGPL conditions and feature revalidation. This is substantial engine replacement work, not an instant flag change. Alternatively remove the helper and bundled GPL engine from the official product and validate an existing external-player route, or redesign the boundary to use a standalone mpv executable's documented JSON IPC. These change delivered behavior and require scope choice and testing. See `boundary-and-alternatives.md`.

This packet makes no assertion that a paid review or contacting upstream is required. Permission from the first-party owner cannot cure incomplete third-party corresponding source or alter third-party licenses.
