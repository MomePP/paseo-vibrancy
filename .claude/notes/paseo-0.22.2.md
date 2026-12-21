# Paseo 0.22.2 port (2026-12-21)

Update & restart to 0.22.2 failed: `readable surface0 foregrounds: expected 8 occurrence(s), found 9`.

## What changed in 0.22.2

- A badge style sheet gained `badgeWarning:{backgroundColor:colors.statusWarning,color:colors.surface0}`:
  badge text on an opaque warning fill, the same ink shape as the existing search
  `highlight`. The other eight sites are unchanged from 0.22.1 (diffed against the
  pristine 0.22.1 renderer).

## Decisions

| Date | Choice | Why | Turned down |
| --- | --- | --- | --- |
| 2026-12-21 | `expect: 9`, the new site patched like the rest | It is ink on an opaque fill; zeroed `surface0` would leave the badge text invisible | Exclude it from the pattern |
| 2026-12-21 | Keep the manifest floor at `>=0.20.0` | Same as the 0.21 and 0.22.0 ports | Raise the floor |

## Checks

- `test/build.test.ts` with `VIBRANCY_PRISTINE` = 0.22.2: 10 pass.
- Not checked on screen: the warning badge's text colour.
