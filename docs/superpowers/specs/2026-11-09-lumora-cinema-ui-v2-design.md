# Lumora Cinema UI V2 — Visual Specification

Date: 2026-11-09

Cinema UI V2 keeps the existing native mpv HWND, transparent owned WebView2, playback state machine and IPC. It changes only the presentation layer.

## Visual language

- Canvas: transparent over the video; black and graphite surfaces only.
- Text: `#F5F7FC` primary, `#A7AFBD` secondary, `#737D8C` metadata.
- Accent: `#8BAFFF`, reserved for focus, progress and selected menu items.
- Controls: 40px hit targets, 48px primary playback target, 10px radius, 180ms ease-out.
- Icons: one 1.7px linear SVG system already supplied by `cinema-icons.mjs`.

## Layout

The top strip is a low contrast title and window action rail. The bottom rail uses a two-stage black gradient and never reserves video layout space. The normal rail is compact; the volume range is visually quiet and expands only on hover/focus. Previous/next remain disabled when the playback source does not expose episode navigation.

Cinema Info is a right-side, narrow floating sheet. Media information remains visible when the sheet opens. Playback performance is a collapsed disclosure inside the sheet; advanced decoder/output/track detail remains a second disclosure. The sheet uses a graphite surface with a restrained blur and no repeated cards.

Menus use the same surface, radius and focus treatment as the info sheet. Hidden controls keep the existing `cinema_overlay({visible:false})` hit-test path. No state-machine or native-window semantics change.

## Motion and accessibility

Visibility, menus and the info sheet use 180ms opacity/translate transitions. Reduced motion disables transitions. Every control keeps a 40px pointer target, visible keyboard focus ring, and an accessible label. Long filenames remain ellipsized with the full value in `title`.
