# Paseo 0.21.0 port (2026-12-11)

Update & restart to 0.21.0 failed: `app surface fill: expected 2 occurrence(s), found 4`.

## What changed in 0.21.0

- Each theme factory calls `deriveBorderLadder({surface0:t.surface0,surface1:…})` before
  `return{surface0:t.surface0,surface1:…}`. The old anchor matched both; the ladder needs the
  opaque colour (`paintHexOver` for `borderFocus`).
- The same call sits between `deriveSurfaceStates(…)` and `return{`, so the four selection and
  page-hover patterns missed.
- The sidebar meta line moved into `WorkspaceMetaLine` (memoised, no `·` separators); the labels
  patch missed.
- Theme factory output keys: unchanged (111 keys, same names).

## Decisions

| Date | Choice | Why | Turned down |
| --- | --- | --- | --- |
| 2026-12-11 | Anchor the surface fill on `return{` | Leaves the border ladder's input opaque | Negative lookbehind on `deriveBorderLadder)(` |
| 2026-12-11 | One shape per anchor, the 0.21.0 one | The knowledge file's rule | Optional ladder groups to keep 0.20 matching |
| 2026-12-11 | Keep the manifest floor at `>=0.20.0` | A floor of 0.21.0 unloads the plugin on 0.20.x, whose Vibrancy copy has no other updater; review recommendation | Raise to 0.21.0 now, as 0.9.0 did for 0.20 |

## Checks

- Census build of the pristine 0.21.0 (count mismatches recorded, not thrown): every patch ok, no MISSED.
- Isolated 0.21.0 build (fresh `PASEO_HOME`, two workspaces on a scratch repo) over CDP: window and
  terminal clear (`rgba(24, 27, 26, 0)`), selected sidebar row `rgba(67, 70, 69, 0.8)`, borders
  `rgba(250, 250, 250, 0.035)` / `0.06`, no large opaque element.
- Labels line not seen on screen: no way to give a workspace labels from the CLI. The unit test
  runs the real 0.21.0 `WorkspaceMetaLine` body through the patch.

## 0.21.2 recheck (2026-12-11)

- The live copy was built by Update & restart on this branch: stamp `0.21.2|vibrancy=68b16bb34490`, no `missed` line.
- Census build of the pristine 0.21.2: every patch ok, no MISSED; same fingerprint as the live copy.
- `test/build.test.ts` with `VIBRANCY_PRISTINE` = 0.21.2: 10 pass.
