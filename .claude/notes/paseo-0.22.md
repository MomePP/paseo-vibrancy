# Paseo 0.22.0 port (2026-12-19)

Update & restart to 0.22.0 failed: `overlay sidebar row hover: expected 2 occurrence(s), found 1`.

## What changed in 0.22.0

- 0.21.6 shipped two sidebar workspace row components, each with its own
  `StyleSheet.create` holding `workspaceRowHovered`. 0.22.0 keeps one. The other
  was deleted, not renamed: `workspaceRowPressed`, `workspaceRowDragging` and
  `sidebarRowSelected` counts halved with it, and no new row-hover key appeared.

## Decisions

| Date | Choice | Why | Turned down |
| --- | --- | --- | --- |
| 2026-12-19 | `expect: 1` for `overlay sidebar row hover` | One shape per anchor, the newest (0.21 port rule) | Accept 1 or 2 to keep 0.21.x building |
| 2026-12-19 | Keep the manifest floor at `>=0.20.0` | Same reason as the 0.21 port: a higher floor unloads the plugin on older installs | Raise the floor to 0.22.0 |

## Checks

- Census of the pristine 0.22.0 renderer (count mismatches recorded, not thrown): only this
  patch mismatched before the fix; no MISSED and no mismatch after.
- `test/build.test.ts` with `VIBRANCY_PRISTINE` = 0.22.0: 10 pass.
- Isolated 0.22.0 build (fresh `PASEO_HOME`, two workspaces on a scratch repo) over CDP:
  sidebar row `rgba(0, 0, 0, 0)` unhovered, `color(srgb 0.153 0.165 0.161 / 0.6)`
  (`#272A29` at 60%, the overlay fill) hovered.
