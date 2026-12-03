# Plugin looks: patching better-paseo and genui (2026-12-03)

## Why

better-paseo 1.8.1 (`a58898e5`, "unify lightweight card toolbars") draws every
tool call, thought and agent notice as a filled card, with no setting. The user
wants paseo-vibrancy to own that choice, plus glass per UI part, for both
better-paseo and genui, each plugin in its own settings section. This reverses
the 2026-11-17 "turned down: patching better-paseo, which is not ours"
(plugin-page-and-better-paseo.md); the user asked for it directly.

## Decisions

- **Two mechanisms.**
  1. *Style rules*: the existing `FLOATING_SURFACES_CSS` in index.html, gated by
     attributes on `<html>`. Live.
  2. *Source patches*: Paseo 0.19 evaluates each plugin's client code from a
     string in `runPluginClientBundle(e, s, p, b)`. One build patch inserts
     `s = __paseoPluginSource(e.pluginId, s)` at the top of that function.
     `__paseoPluginSource` and its tables are baked into the bundle prefix (like
     `ALPHA_HELPER`), so they exist before any plugin runs. The vibrancy client
     plugin cannot install it: plugins load in catalog order, so better-paseo and
     genui run before paseo-vibrancy.
- **Live state is attributes on `<html>`.** pv.js's `rendererScript` sets
  `data-pv-<plugin>` (`on`/`off`) and `data-pv-<plugin>-<part>` (the mode) for
  every part, the same way it already sets `--paseo-tint`. Glass and borderless
  modes resolve through CSS variables, so they switch instantly. Flat changes a
  React prop and shows on the next redraw; the screen offers Reload.
- **Defaults are written so the first paint is right.** A rule for a default-on
  look matches `:root:not([data-pv-x-part="stock"]):not([data-pv-x="off"])`, so
  it holds before pv.js has set anything.
- **Replacement text has no quotes or backslashes.** better-paseo ships its code
  minified inside a string literal; Paseo's esbuild re-quotes it (single quotes
  in 1.8.1). Replacements call prefix helpers with numeric part ids.
- **A source patch never breaks a plugin.** Each entry that misses, or matches a
  different number of times than expected, is skipped and recorded. Any throw
  returns the original source. Results go to `globalThis.__paseoPluginPatches`,
  which the Vibrancy screen shows per row.
- **Off means stock.** With a plugin's switch off at load, its source is not
  transformed and its rules do not match.

## Evidence

- Paseo 0.19.0-beta.1 bundle: `_e.runPluginClientBundle=function(e,s,p,b=()=>{}){const y=e.pluginId,`;
  the only evaluator, called from `installCatalog`.
- Client compile: `compiler-build.js` `compileTarget` + `minifyClientBundle`
  (`minifyIdentifiers: false`), reproduced by `scripts/check-plugin-patches.mjs`.
- better-paseo 1.8.1: three `timelineCard:!0` sites (tool `_m`, thought `pme`,
  notice `aU`); card fill `function Xo(e){return{borderRadius:le.block,backgroundColor:e.v2.surfaceCode}}`.
- genui 0.3.3: identifiers kept; 26 `backgroundColor:theme.colors.surface1`,
  103 `…surface2`; no colour maths on surface colours.

## Turned down

- Asking better-paseo upstream for a setting; pinning 1.8.0; editing the
  installed plugin on disk (an update overwrites it).
- Installing the transform from the vibrancy client plugin (load order).

## Later decisions (2026-12-03)

- **Paseo 0.19.0 floor** (user, after 0.19.0 shipped): drop the 0.18 idle
  frame-rate patches and the `requires`/`absent` mechanism; SDK devDependency
  pinned to 0.19.0. The 0.19.0 bundle's anchors and plugin compiler match beta.1.
- **No genui pop-ups row**: genui has no pop-up surface of its own (the diagram
  pop-out is Paseo's Modal, already glass; the lightbox is a black scrim).
- **Floating parts' non-glass mode is "Solid", an opaque wash fill**, and so is
  better-paseo's master switch off (review finding): the build clears the
  `surface0` those surfaces fill from, so "as better-paseo draws them" would be
  see-through. Turned down: dropping the non-glass mode.
- **Device identity is a random id** in `paseo-vibrancy-device` beside the
  settings file, written by pv.js and read by the daemon (review finding: a
  hostname hash drifts when the Mac's hostname changes).
- **Open, not done**: comment-sicko's structural reshapes (schema casts,
  `PartKind` split, pv.js attribute names generated from shared code).
