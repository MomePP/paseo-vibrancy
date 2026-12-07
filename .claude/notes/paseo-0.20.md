# Paseo 0.20.0 and better-paseo 1.8.2

Decisions taken 2026-12-07 while porting the patch tables to Paseo 0.20.0.

- **Patch every renderer chunk.** 0.20.0 splits the renderer; the terminal
  pane is its own chunk. The entry bundle and its chunks are patched as one
  text, so expected counts still span the whole renderer. Turned down:
  a Patcher over many sources (more churn in the engine and every test for
  the same result).
- **Glass the page hover and selection at the theme factory.** 0.20.0 moved
  hovered, pressed and selected rows, tabs, the combobox and the diff's active
  header to `surfaceHover`/`surfaceSelected`, derived opaque. Hover becomes the
  factory's `interactionHighlight`, selection is glassed like the sidebar's
  (dark: `surface3` at 0.8). Turned down: one anchor per call site (about 25
  sites, each one more anchor to break).
- **Dropped "glass diff active header".** The header reads `surfaceHover`,
  which the factory patch already makes the hover glass.
- **Dropped "codex file group".** better-paseo 1.8.2 draws the file group
  with no fill. On 1.8.1 the group keeps better-paseo's own fill until it is
  updated. "work summary card" matches both 1.8.1 and 1.8.2.
- **Not ours: the Agent steps menu's clipped inset.** Reproduced in stock
  0.20.0 with better-paseo 1.8.1: the menu pulls back 12px for a host popover
  inset 0.20.0 no longer has. Upstream RoundRedDot/better-paseo#104, open.
  Owner, 2026-12-07: wait for upstream. Turned down: a paseo-vibrancy source
  patch that drops the pull-back.
  2026-12-10: better-paseo 1.8.3 fixes it; nothing to do here.
- **Not ours: sent images missing from the user bubble.** better-paseo 1.8.1's
  bubble passes 0.20.0's image objects to `Image` as a URI; 1.8.2 hands
  messages with images to Paseo's own bubble (upstream #88, #93).
- **Floor raised to 0.20.0** (review finding): a build defaults to the
  running app's version, and these tables miss eight patches on 0.19.3, the
  window chrome repaint among them, which leaves the whole window opaque. The
  SDK devDependency follows the floor, as it did for 0.19.0.
- **Left as is:** the light theme's `surfaceWorkspace` (`surface0`, opaque),
  unpatched in 0.19 too.
