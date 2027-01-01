# Paseo 0.23.0 port (2026-12-29)

Update & restart to 0.23.0 failed: `readable surface0 foregrounds: expected 9 occurrence(s), found 7`.

That count stopped the build first, but eight more patches found nothing. Raising the count alone
would have built a copy with those looks missing. The Sidebar edges styles also stopped working,
which no patch count shows.

## What changed in 0.23.0

| Patch | What changed upstream | Decision |
| --- | --- | --- |
| readable surface0 foregrounds | The two dictation buttons moved to `accentForeground` | `expect: 7` |
| overlay sidebar row hover, overlay file tree row hover | Every sidebar and tree row takes its fill from `components/sidebar-surface.tsx`: `sidebar*` docked, `surface0*` in an overlay | One patch on both hover fills |
| trailing scrim per caller | A row in an overlay sidebar now asks for `surfaceHover` and `surfaceSelected`, which drew a block behind its kebab | Both clear, like the sidebar tokens |
| clear tab scrim, tab label gutter, tab width carries closable flag, tab width with gutter | Tabs size themselves in CSS. On touch screens a tab keeps room for its close button and drops the scrim (`reserveCloseButtonSpace`) | One patch turns that mode on for every closable tab |
| tab max width with gutter | `tabIconWidth` left the metrics object | Same 18px, new anchor |
| overlay panel fill | The panel's side and width are one style entry | New anchor |
| subtle resize handle | The handle is a neutral line at 25% opacity | Patch deleted |
| glass message bubble | "Show more" sits over the cut message, on a cover in the stock bubble colour | The message fades out above the button; the cover is clear |
| scroll fades | The Plugins pages and the list beside an open Settings item have scrollers of their own | Added to the faded scrollers |
| Sidebar edges styles | The docked sidebars' edges are `dock-divider-*` elements, no longer a border and the resize handle's fill | Styles moved to them |

The last three rows came from the review or from looking at the screen: no patch count shows them.
`test/build.test.ts` now also checks every test id the stylesheet uses against the pristine renderer.

## Terminal patches: all still needed

0.23.0 moved the daemon's terminal state to `libghostty-vt`, and the experimental GPUI app draws with
Ghostty. The Electron app still draws with xterm.js, which hardcodes `cursorStyle:"bar"` and
`lineHeight:1.0`, takes its font from Paseo's Code font and is opaque by default. Paseo has no
setting for any of it. The daemon replays a cursor shape only when a program chose one, so the
Cursor setting holds after a terminal reattaches. Look again if the Electron app drops `@xterm/xterm`.

## Decisions

| Date | Choice | Why | Turned down |
| --- | --- | --- | --- |
| 2026-12-29 | Hover is the overlay fill on every sidebar row | Upstream paints them from one style | Patch each caller to keep group headers on the lighter hover |
| 2026-12-29 | Keep the Glass card's fitted-tabs rules | With and without them the "+" is never clipped from 1010 to 1420px; with them the tabs stay even | Delete them |
| 2026-12-29 | Keep the manifest floor at `>=0.20.0`; the build targets 0.23.0 only | Same as the earlier ports | Accept both shapes |

## Checks

- Census of the pristine 0.23.0 renderer: 9 mismatches before, none after. Full build: 62 notes, all ok.
- `test/build.test.ts` with `VIBRANCY_PRISTINE` = 0.23.0: 11 pass.
- Isolated 0.23.0 copy over CDP: row, tree and tab hover; tab room (label ends 4px before the
  close button); 15 tabs scrolling with the fade; Fade and Glass card; all four Sidebar edges;
  Settings' edge; the sliding sidebar at 560px; light mode; the plugin's settings page;
  a cut message; the terminal's cursor, font, colours and clear background, before and after a reload,
  and its OSC 10 and 11 replies.
- CDP screenshots leave out the native glass. Not run on Windows.

# Paseo 0.23.3 port (2027-01-01)

Every patch still hit and the build passed, but two looks broke. Look at the screen and at any count
that drops, not only at misses.

| What changed in 0.23.3 | Effect | Decision |
| --- | --- | --- |
| A diff's header stays at the top until the next one is all the way under it | Two names over each other in Glass card | `DIFF_HEADER_PUSH`: the next header pushes it out in card mode, as before |
| The header at the top is lifted over review comments, its text too | Only the text would be over them, as our card's fill is under | The text stays at z-index 2 in card mode |
| The Settings rows' hover style is now `hovered` | Solid hover; the sweep went from 33 to 31 places | Match it; the real-build test fails on any sidebar hover left solid |
| The Settings host dropdown is gone | The other place the sweep lost | None needed |

Two patterns took 25 of the 28 s of patching: they began with a bare `[\w$]+`, which rescans long
encoded strings from every character. A lookbehind in front brings it to 4 s, with identical output.

Turned down: the push in Fade and None too (their headers are close to solid, so Paseo's new way works).
