# Floating-surface audit (2026-12-09, fixes 2026-12-10)

Question: besides the Work card hover tip (PR #30), which better-paseo surfaces render
see-through under Vibrancy, and does better-paseo 1.8.3 fix any of them?

## better-paseo 1.8.3

- Source (tag 1.8.3) still fills the hover tip, the Tasks file panel, the row fade and the
  switch knob from `surface0`. None is fixed upstream.
- `scripts/check-plugin-patches.mjs --dir <1.8.3 built with build-client.mjs --install>`:
  every part applied, 4/4 style hooks. Compiling the raw `.tsx` source instead reports three
  false MISSED rows; always check the install build.

## Findings, checked in an isolated Paseo-Vibrancy 0.20.3 over CDP

| Surface | Reachable on desktop | Outcome |
| --- | --- | --- |
| Work card hover tip | yes | fixed in #30 (menus) |
| Tasks file panel (`sidebar-file-panel`) | yes | board-tips glass |
| Row fade on flat rows (Work details side panel steps) | yes, default settings | fill = colour under the row |
| Row fade on glass cards | yes | left opaque `surfaceCode`: hides text, darker block |
| Off switch knob | yes | `--paseo-wash-base` |
| Codex file row hover | Codex agents only | left as is: hover turns opaque, text stays hidden |
| `timeline-image-menu`, `markdown-block-menu` | no: `Platform.OS !== "web"` only | no selector added |

## Decisions

| Date | Choice | Why | Turned down |
| --- | --- | --- | --- |
| 2026-12-10 | Opaque fill under row buttons, matched to the panel colour | Renders on the real surface; a glass details panel is overlay fill over a solid flood, so the mix matches it exactly | `backdrop-filter` on the fade: did not blur in the app (text crisp under the buttons) and Chromium ignores `mask-image` for the backdrop |
| 2026-12-10 | No rule for the touch-only menus | Paseo desktop is RN web; both open only on iOS/Android | Adding selectors that never match |
| 2026-12-10 | Leave card fades and Codex hover opaque | Text stays hidden; only the shade differs from the glass card | Blur (does not render), frost fill (text shows through) |

## Isolated instance

`.claude/test/isolated-home.sh <root>` copies agents, projects, `paseo.db`, plugin settings and
Vibrancy settings, and copies each omp session file under `<root>/sessions`, pointing the
agent record there. A resumed omp then writes only the copy. Claude agents are disabled.
Clear `<root>/userdata/IndexedDB` after editing a session copy: the renderer caches timelines.
`screencapture -l` of an occluded window returns a stale frame; use CDP screenshots.
