# Sidebar nav separator vs tab row border (2026-12-13)

The line under better-paseo's Tasks row sat 1px above the tab row's bottom border.

- Paseo 0.21.2 sizes (pristine renderer): sidebar header 36px; plugin nav = rows of
  `SIDEBAR_ONE_LINE_ROW_HEIGHT` (28px minimum on desktop) + `paddingBottom` 6px, then the 1px
  `sidebar-nav-separator`; `workspace-tabs-row` is 36px with a 1px bottom border. So the
  separator is at y=70..71 and the border at y=71..72. These are Paseo's layout constants;
  better-paseo only supplies the row.
- Measured over CDP (isolated 0.21.2, Maple Mono NF 13px): before nav [36,70] sep [70,71]
  tabs [36,72]; after nav [36,71] sep [71,72].

## Decisions

| Date | Choice | Why | Turned down |
| --- | --- | --- | --- |
| 2026-12-13 | `[data-testid="sidebar-nav-scroll"] { min-height: 35px }` in the floating-surfaces stylesheet | One row meets the border; several rows, larger fonts and no plugin items are untouched | A bundle patch of `paddingBottom` (fragile, moves multi-row layouts too); `height` (clips extra rows) |
| 2026-12-17 | Rule removed | better-paseo 1.9.0 replaced the Tasks row with a Tasks overview card (`sidebar-overview`, 156px) inside the same nav, which is 162px tall, so the min-height no longer did anything and the line under it is no longer meant to meet the tab row. Owner's call, knowing the cost: better-paseo still draws the old one-line row with Sidebar style Classic, while the overview loads, and on a Paseo too old for the overview, and there the line again sits 1px above the tab row's border | Keeping it, as a no-op under the Overview card (the reviewer's and my recommendation) |
| 2026-12-17 | New better-paseo part `tasks-card` (Solid, Glass, Borderless; default Glass), kind `panel`, styled by `PANEL_RULES` in the plugin-looks stylesheet | better-paseo compiles its tasks chunk with `new Function`, so Paseo's plugin bundle hook (where source patches run) never sees the card; its `data-testid`s and inline styles are what a stylesheet can reach. Controls carrying an inline fill (`[data-testid^="sidebar-overview-"][style*="background-color"]`) get `--colors-foreground` at 6/10/14% (rest/hover/press, better-paseo's own ratios) so pills stay see-through; the status dots carry a fill too but no such test id | A source patch (cannot reach the chunk); a `[style*="background-color"]` selector without the test id (repaints the status dots); a Flat mode (no card at all) — Borderless covers it |

Measured 2026-12-17 over CDP on a copy built from the branch (Paseo 0.21.5, better-paseo 1.9.0): default glass card `color(srgb … / 0.35)`, pills 6%, hover 10%; borderless card transparent with no border or shadow; Solid and the plugin switched off leave `rgb(39, 42, 41)` and pills `rgb(52, 54, 54)`; `sidebar-nav-scroll` min-height `0px`.

Not covered by the 2026-12-13 rule (moot since its removal): UI font size from about 17px up grew the row past 28px, so the lines missed again.
