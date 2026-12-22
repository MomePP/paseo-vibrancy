# Renderer patches for the Paseo release after 0.22.3

Checked against 0.22.3-nightly.20261222.1 (arm64), where four renderer patches
reported `MISSED` on develop.

| Patch | What changed upstream | Decision |
| --- | --- | --- |
| glass composer | `inputWrapper` takes its gap and border width from `COMPOSER_ROW_GAP` / `COMPOSER_BORDER_WIDTH` | Pattern accepts any value there |
| kebab gutter | `trailingActionSlotReserved` is now `{minWidth:18}` drawn on top of `trailingActionSlot` | One match over both styles; each gets `paddingRight:22` (0.22.3 output unchanged) |
| overlay panel fill | The panel style array's last entry is now `C.panel` (motion style), and the memo cache writes run in another order | Anchor on the `!docked&&{width}` entry's definition instead of the cache-write order |
| subtle resize handle | `ResizeHandle` rewritten: the line is `colors.foreground` at opacity 0.25, shown only on hover or drag; no accent | Not ported. Upstream now does what the patch did (a quiet, hue-free line). Delete the patch once a stable release carries the new handle; until then the nightly report shows it `MISSED` |

2026-12-22. Proof: the full build from pristine 0.22.3 hashes identical to the
develop baseline apart from the signed executable (unsigned executable
identical); the nightly reports 56 ok and the one MISSED above, and its patched
renderer chunks parse. Not seen on screen.
