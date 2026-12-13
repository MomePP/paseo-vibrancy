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

Not covered: UI font size from about 17px up grows the row past 28px, so the lines miss again (as before).
