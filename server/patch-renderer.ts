/**
 * Ports `renderer_path`, `patch_renderer` and `patch_index_html` from the
 * former paseo-repatch script. Table/constant inputs live in
 * `./renderer-patches.ts`; term resolution lives in `./ghostty.ts`.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { HOST_PLATFORM } from "../shared/platform.ts";
import type { HostPlatform } from "../shared/platform.ts";
import type { TermMetrics } from "./ghostty.ts";
import { resourcesDir } from "./layout.ts";
import { UPDATE_BRIDGE_GLOBAL } from "../shared/update-bridge.ts";
import { Patcher } from "./patch-engine.ts";
import { PLUGIN_BUNDLE_HOOK, PLUGIN_SOURCE_CALL } from "./plugin-source.ts";
import {
  ALPHA_HELPER,
  ARCHIVE_HIDES_STAT,
  BACKDROP_MASKS,
  CLEAR_LINES,
  COMPOSER_GAP,
  DIFF_CODE_BOX,
  DIFF_HEADER_CARD,
  DIFF_HEADER_PUSH,
  DIFF_LINE_BLOCKS,
  DIFF_SCROLL_CLEAR,
  FILE_TAB_REUSE,
  FLOATING_SURFACES_CSS,
  GLASS_SURFACES,
  HOVER_HIGHLIGHT,
  HTML_FLASH_GUARD,
  HTML_WASH_REPLACEMENT,
  INK_SURFACE0,
  KEBAB_CHIP,
  LABELS_LINE,
  NATIVE_UPDATES,
  NAVIGATOR_BACKDROP,
  OVERLAY_PANEL_FILL,
  PANE,
  PLUGIN_LOOKS_CSS,
  PLUGIN_SOURCE_PREFIX,
  POPUP_CUT_SCRIPT,
  RENDERER_PATCHES,
  ROW_SHORTCUT,
  SCRIM_COLOURS,
  SELECTION_FILLS,
  SOLID_BACKDROP_SVG,
  STOCK_ANSI,
  SURFACE_PATCHES,
  TAB_FILLS,
  TAB_GLASS,
  TERMINAL_DAEMON_BACKGROUND,
  TERMINAL_METRICS,
  TERMINAL_METRICS_SYNC,
  TOP_ROW_DROPS,
  UPDATE_BRIDGE_PREFIX,
  WINDOW_CHROME_PAYLOAD,
} from "./renderer-patches.ts";

/**
 * The entry bundle index.html loads, then every sibling `.js` chunk: since
 * Paseo 0.20.0 the renderer is split, and the terminal pane loads from a chunk
 * of its own. The entry is named by index.html (its filename carries a
 * content hash) and comes first, so the helpers `patchRenderer` prepends land
 * in it.
 */
export function rendererFiles(app: string, platform: HostPlatform = HOST_PLATFORM): string[] {
  const web = join(resourcesDir(app, platform), "app-dist");
  const html = readFileSync(join(web, "index.html"), "utf8");
  const names = [...new Set(Array.from(html.matchAll(/index-[0-9a-f]+\.js/g), (m) => m[0]))].sort();
  if (names.length !== 1) {
    throw new Error(`renderer: index.html references ${names.length} bundles, expected 1`);
  }
  const jsDir = join(web, "_expo", "static", "js", "web");
  const entry = names[0]!;
  if (!existsSync(join(jsDir, entry))) {
    throw new Error(`renderer: ${entry} referenced by index.html but missing on disk`);
  }
  const chunks = readdirSync(jsDir).filter((name) => name.endsWith(".js") && name !== entry).sort();
  return [entry, ...chunks].map((name) => join(jsDir, name));
}

const CHUNK_SEPARATOR = "\n/*paseo-vibrancy:chunk*/\n";

/**
 * Patches the entry bundle and its chunks as one text, so each patch's
 * expected count holds across the whole renderer wherever Paseo put the code.
 * The helpers land in the entry; every chunk only registers Metro module
 * factories, which run once the entry, past its helper `var`s, requires them.
 */
export function patchRendererChunks(sources: string[], term: TermMetrics): { sources: string[]; notes: string[] } {
  const { src, notes } = patchRenderer(sources.join(CHUNK_SEPARATOR), term);
  const patched = src.split(CHUNK_SEPARATOR);
  if (patched.length !== sources.length) {
    throw new Error(`renderer: patching left ${patched.length} chunks of ${sources.length}`);
  }
  return { sources: patched, notes };
}

export function patchRenderer(src: string, term: TermMetrics): { src: string; notes: string[] } {
  const patcher = new Patcher(src);

  for (const { label, old, replacement, expect } of RENDERER_PATCHES) {
    patcher.replace(label, old, replacement, expect);
  }

  // Full scope only — the content pane is cleared, not painted opaque, so
  // PANE (a CSS var) is what both the navigator backdrop and the scrim
  // table's surface0 entry show through to.
  patcher.replace("react-navigation backdrop (full glass)", NAVIGATOR_BACKDROP, `background:${PANE}`, 1);

  if (term.ansi === "oxocarbon") {
    patcher.replaceRe(STOCK_ANSI.label, STOCK_ANSI.pattern, STOCK_ANSI.replacement, STOCK_ANSI.expect);
  }

  patcher.src = ALPHA_HELPER + patcher.src;
  patcher.notes.push("ok      alpha helper (1x)");

  for (const { label, pattern, replacement, expect } of SURFACE_PATCHES) {
    patcher.replaceRe(label, pattern, replacement, expect);
  }
  patcher.replaceRe(
    TERMINAL_DAEMON_BACKGROUND.label,
    TERMINAL_DAEMON_BACKGROUND.pattern,
    TERMINAL_DAEMON_BACKGROUND.replacement,
    TERMINAL_DAEMON_BACKGROUND.expect,
  );
  patcher.replaceRe(
    OVERLAY_PANEL_FILL.label,
    OVERLAY_PANEL_FILL.pattern,
    OVERLAY_PANEL_FILL.replacement,
    OVERLAY_PANEL_FILL.expect,
  );
  for (const { label, pattern, replacement, expect } of SELECTION_FILLS) {
    patcher.replaceRe(label, pattern, replacement, expect);
  }

  patcher.replaceRe(
    WINDOW_CHROME_PAYLOAD.label,
    WINDOW_CHROME_PAYLOAD.pattern,
    WINDOW_CHROME_PAYLOAD.replacement,
    WINDOW_CHROME_PAYLOAD.expect,
  );

  // JSON-quoted so a family list with spaces lands as one string literal.
  // `$1`/`$2` in the fallback text are backreferences into TERMINAL_METRICS'
  // own match, carrying the resolver call through unchanged.
  const family =
    term.fontFamily === null
      ? "(0,$1.resolveTerminalFontFamily)($2.fontFamily)"
      : JSON.stringify(term.fontFamily);
  const size =
    term.fontSize === null ? "(0,$1.resolveTerminalFontSize)($2.fontSize)" : String(term.fontSize);
  // Two keys rather than one: xterm reads fontWeight for normal text and
  // fontWeightBold for SGR 1, and how heavy a TUI looks is mostly the
  // second. Absent constants emit neither key, which is not the same as
  // writing xterm's own defaults back in.
  const weights = (
    [
      ["fontWeight", term.fontWeight],
      ["fontWeightBold", term.fontWeightBold],
    ] as const
  )
    .filter(([, value]) => value !== null)
    .map(([key, value]) => `${key}:${typeof value === "string" ? JSON.stringify(value) : value},`)
    .join("");
  patcher.replaceRe(
    "terminal metrics",
    TERMINAL_METRICS,
    `cursorStyle:"${term.cursorStyle}",fontFamily:${family},fontSize:${size},${weights}$3lineHeight:${term.lineHeight},`,
    1,
  );
  // Unlike the family and the size, the weights need this one site only: the
  // settings-sync effect reassigns fontFamily and fontSize and nothing else.
  if (term.fontFamily !== null || term.fontSize !== null) {
    patcher.replaceRe(
      "terminal metrics (settings sync)",
      TERMINAL_METRICS_SYNC,
      `.options.fontFamily=${family},$3.options.fontSize=${size}`,
      1,
    );
  }

  patcher.replaceRe(
    DIFF_SCROLL_CLEAR.label,
    DIFF_SCROLL_CLEAR.pattern,
    DIFF_SCROLL_CLEAR.replacement,
    DIFF_SCROLL_CLEAR.expect,
  );
  for (const { label, pattern, replacement, expect } of [...GLASS_SURFACES, ...CLEAR_LINES, ...TOP_ROW_DROPS, COMPOSER_GAP, DIFF_HEADER_CARD, DIFF_HEADER_PUSH, DIFF_CODE_BOX, ...DIFF_LINE_BLOCKS]) {
    patcher.replaceRe(label, pattern, replacement, expect);
  }
  patcher.replaceRe(INK_SURFACE0.label, INK_SURFACE0.pattern, INK_SURFACE0.replacement, INK_SURFACE0.expect);
  patcher.sweepRe(HOVER_HIGHLIGHT.label, HOVER_HIGHLIGHT.pattern, HOVER_HIGHLIGHT.replacement);
  patcher.sweepRe(BACKDROP_MASKS.label, BACKDROP_MASKS.pattern, BACKDROP_MASKS.replacement);
  patcher.replaceRe(SCRIM_COLOURS.label, SCRIM_COLOURS.pattern, SCRIM_COLOURS.replacement, SCRIM_COLOURS.expect);
  patcher.sweepRe(KEBAB_CHIP.label, KEBAB_CHIP.pattern, KEBAB_CHIP.replacement);
  patcher.replaceRe(ROW_SHORTCUT.label, ROW_SHORTCUT.pattern, ROW_SHORTCUT.replacement, ROW_SHORTCUT.expect);
  patcher.replaceRe(
    ARCHIVE_HIDES_STAT.label,
    ARCHIVE_HIDES_STAT.pattern,
    ARCHIVE_HIDES_STAT.replacement,
    ARCHIVE_HIDES_STAT.expect,
  );
  patcher.replaceRe(LABELS_LINE.label, LABELS_LINE.pattern, LABELS_LINE.replacement, LABELS_LINE.expect);
  patcher.replaceRe(TAB_FILLS.label, TAB_FILLS.pattern, TAB_FILLS.replacement, TAB_FILLS.expect);
  for (const { label, pattern, replacement, expect } of TAB_GLASS) {
    patcher.replaceRe(label, pattern, replacement, expect);
  }
  patcher.replaceRe(FILE_TAB_REUSE.label, FILE_TAB_REUSE.pattern, FILE_TAB_REUSE.replacement, FILE_TAB_REUSE.expect);
  patcher.replaceRe(NATIVE_UPDATES.label, NATIVE_UPDATES.pattern, NATIVE_UPDATES.replacement, NATIVE_UPDATES.expect);
  // Only with the patch in: the client keeps its own sidebar notice when the page has no bridge.
  if (patcher.src.includes(`${UPDATE_BRIDGE_GLOBAL}.check(`)) {
    patcher.src = UPDATE_BRIDGE_PREFIX + patcher.src;
  }

  patcher.replaceRe(
    PLUGIN_BUNDLE_HOOK.label,
    PLUGIN_BUNDLE_HOOK.pattern,
    PLUGIN_BUNDLE_HOOK.replacement,
    PLUGIN_BUNDLE_HOOK.expect,
  );
  if (patcher.src.includes(`=${PLUGIN_SOURCE_CALL}(`)) {
    patcher.src = PLUGIN_SOURCE_PREFIX + patcher.src;
  }

  return { src: patcher.src, notes: patcher.notes };
}

/** Turns the pre-mount flash guard into the one layer carrying the live tint. */
export function patchIndexHtml(html: string, padding: string): { html: string; notes: string[] } {
  const notes: string[] = [];
  let src = html;

  const flashGuard = new RegExp(HTML_FLASH_GUARD.source, "g");
  const hits = [...src.matchAll(flashGuard)].length;
  src = src.replace(flashGuard, HTML_WASH_REPLACEMENT);
  if (hits !== 1) {
    notes.push(`MISSED  window wash: expected 1 flash-guard rule, found ${hits}`);
  } else {
    notes.push("ok      window wash (1x)");
  }

  // The dim and the floating-surfaces stylesheet are independent patches, so a
  // miss on one must not skip the other.
  if (!src.includes("</head>")) {
    notes.push("MISSED  glass floating surfaces: no </head> to inject before");
  } else {
    const css = FLOATING_SURFACES_CSS.replace("__PADDING__", padding);
    src = src.replace("</head>", `${css}  </head>`);
    notes.push("ok      glass floating surfaces (1x)");
    src = src.replace("</head>", `${PLUGIN_LOOKS_CSS}  </head>`);
    notes.push("ok      plugin looks (1x)");
  }

  const body = /<body\b[^>]*>/;
  if (!body.test(src)) {
    notes.push("MISSED  solid floating backdrop: no <body> to inject after");
  } else {
    src = src.replace(body, (open) => `${open}${SOLID_BACKDROP_SVG}`);
    notes.push("ok      solid floating backdrop (1x)");
  }

  if (!src.includes("</body>")) {
    notes.push("MISSED  glass under popups: no </body> to inject before");
  } else {
    src = src.replace("</body>", () => `${POPUP_CUT_SCRIPT}  </body>`);
    notes.push("ok      glass under popups (1x)");
  }

  return { html: src, notes };
}
