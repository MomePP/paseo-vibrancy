import { partId } from "../shared/plugin-looks.ts";
import type { PartKey } from "../shared/plugin-looks.ts";
import type { PluginPatch, PluginPatchTables } from "./plugin-source.ts";

/**
 * Source patches for other plugins, applied by `__paseoPluginSource` while Paseo
 * evaluates each plugin's client code (see `plugin-source.ts`). Each part's
 * entries are checked against the plugin's compiled client by
 * `scripts/check-plugin-patches.mjs`, and by the tests against excerpts cut from
 * that compile (`test/fixtures/`).
 *
 * Minified names change with every release, so an anchor is the code's shape and
 * its property names (`timelineCard`, `.v2.surfaceCode`), with names captured
 * rather than written out. better-paseo ships its code inside a string literal
 * that Paseo re-quotes: a replacement has no quote or backslash characters (a
 * test enforces it), and an anchor that must cross a quote uses `.` for it.
 * Replacements call the prefix's helpers with numeric part ids.
 */

const bp = (key: PartKey<"better-paseo">): number => partId("better-paseo", key);
const gu = (key: PartKey<"genui">): number => partId("genui", key);


// --- better-paseo ------------------------------------------------------------
//
// One function, `timelineCardSurface(tokens)`, is the fill of every card better-paseo
// draws: tool calls, thoughts and notices, but also code blocks, Codex cards and the
// work summary. It takes a second argument, the part id, and fills through that
// part's variable. Each call site passes its own part, or the `timelineCard` value
// it was given: `__paseoPluginCard` makes that value the part id (a card) or false
// (flat), so the frame sites need no part of their own.

const CARD_SURFACE: PluginPatch<"better-paseo"> = {
  parts: ["tools", "thoughts", "notices", "code-blocks", "codex-cards", "work-summary"],
  label: "card surface takes a part",
  pattern: /function ([\w$]+)\(([\w$]+)\)\{return\{borderRadius:([\w$]+)\.block,backgroundColor:\2\.v2\.surfaceCode\}\}/g,
  replacement:
    "function $1($2,__paseoPluginSlot){return{borderRadius:$3.block,backgroundColor:__paseoPluginFill(__paseoPluginSlot,$2.v2.surfaceCode)}}",
  expect: 1,
};

export const BETTER_PASEO_PATCHES: readonly PluginPatch<"better-paseo">[] = [
  CARD_SURFACE,
  {
    parts: ["tools"],
    label: "tool call card prop",
    pattern: /timelineCard:!0(?=,data:[\w$]+,previewKey:)/g,
    replacement: `timelineCard:__paseoPluginCard(${bp("tools")})`,
    expect: 1,
  },
  {
    parts: ["thoughts"],
    label: "thought card prop",
    pattern: /timelineCard:!0(?=,segmentation:)/g,
    replacement: `timelineCard:__paseoPluginCard(${bp("thoughts")})`,
    expect: 1,
  },
  {
    parts: ["notices"],
    label: "notice card prop",
    pattern: /timelineCard:!0(?=,data:[\w$]+,tokens:[\w$]+,at:)/g,
    replacement: `timelineCard:__paseoPluginCard(${bp("notices")})`,
    expect: 1,
  },
  {
    parts: ["tools", "thoughts"],
    label: "frame fill passes the card value",
    pattern: /([\w$]+)\?\{style:([\w$]+)\(([\w$]+)\)\}:\{\}/g,
    replacement: "$1?{style:$2($3,$1)}:{}",
    expect: 2,
  },
  {
    parts: ["tools", "thoughts"],
    label: "sticky card header passes the card value",
    pattern: /([\w$]+)\?\[([\w$]+)\(([\w$]+)\),([\w$]+)\.cardHeader\]/g,
    replacement: "$1?[$2($3,$1),$4.cardHeader]",
    expect: 1,
  },
  {
    parts: ["notices"],
    label: "notice overlay fill",
    pattern: /(\{pointerEvents:[^,]{1,8},style:\[)([\w$]+)\(([\w$]+)\)(?=,\{position:[^,]{1,10},top:0,bottom:0,left:0,right:)/g,
    replacement: `$1$2($3,${bp("notices")})`,
    expect: 1,
  },
  {
    parts: ["notices"],
    label: "notice content fill",
    pattern: /(\.contentBox,[\w$]+&&)([\w$]+)\(([\w$]+)\)\]/g,
    replacement: `$1$2($3,${bp("notices")})]`,
    expect: 1,
  },
  {
    parts: ["code-blocks"],
    label: "markdown code card",
    pattern: /(markdown-code-card[^,]{0,2},style:\[)([\w$]+)\(([\w$]+)\)/g,
    replacement: `$1$2($3,${bp("code-blocks")})`,
    expect: 1,
  },
  {
    parts: ["codex-cards"],
    label: "codex file group",
    pattern: /(testID:[^,]{1,2}codex-file-group[^,]{0,2},style:[\w$]+===void 0\?\{[^{}]*\}:)([\w$]+)\(([\w$]+)\)/g,
    replacement: `$1$2($3,${bp("codex-cards")})`,
    expect: 1,
  },
  {
    parts: ["codex-cards"],
    label: "codex block",
    pattern: /([\w$]+\?)([\w$]+)\(([\w$]+)\)(?=:\{borderWidth:1,borderColor:\3\.v2\.border,borderRadius:6,overflow:)/g,
    replacement: `$1$2($3,${bp("codex-cards")})`,
    expect: 1,
  },
  {
    parts: ["codex-cards"],
    label: "prose card",
    pattern: /(\.View,\{style:)([\w$]+)\(([\w$]+)\)(?=,children:\[\(0,[\w$]+\.jsxs\)\([\w$]+,\{title:[\w$]+\([\w$]+,[\w$]+\),tokens:\3,height:)/g,
    replacement: `$1$2($3,${bp("codex-cards")})`,
    expect: 1,
  },
  {
    parts: ["codex-cards"],
    label: "insight block",
    pattern: /(insight:\{minWidth:0,borderRadius:[\w$]+\.block,backgroundColor:)([\w$]+)\.v2\.surfaceCode/g,
    replacement: `$1__paseoPluginFill(${bp("codex-cards")},$2.v2.surfaceCode)`,
    expect: 1,
  },
  {
    parts: ["work-summary"],
    label: "work summary card",
    pattern: /(\.View,\{style:)([\w$]+)\(([\w$]+)\)(?=,children:\(0,[\w$]+\.jsx\)\([\w$]+,\{card:!0,expanded:!1,onToggle:)/g,
    replacement: `$1$2($3,${bp("work-summary")})`,
    expect: 1,
  },
  {
    parts: ["work-summary"],
    label: "work summary files card",
    pattern: /(files:\{\.\.\.)([\w$]+)\(([\w$]+)\)(?=,marginTop:)/g,
    replacement: `$1$2($3,${bp("work-summary")})`,
    expect: 1,
  },
  {
    parts: ["tool-output"],
    label: "highlighted code container",
    pattern: /(container:[\w$]+\?\{\.\.\.[\w$]+\}:\{\.\.\.[\w$]+,backgroundColor:)([\w$]+)\.v2\.surfaceCode(?=,borderRadius:[\w$]+\.block,overflow:)/g,
    replacement: `$1__paseoPluginFill(${bp("tool-output")},$2.v2.surfaceCode)`,
    expect: 1,
  },
  {
    parts: ["tool-output"],
    label: "github body terminal",
    pattern: /(terminal:\{padding:10,borderRadius:[\w$]+\.block,backgroundColor:)([\w$]+)\.surfaceCode/g,
    replacement: `$1__paseoPluginFill(${bp("tool-output")},$2.surfaceCode)`,
    expect: 1,
  },
  {
    parts: ["tool-output"],
    label: "image preview container",
    pattern: /(container:\{borderRadius:[\w$]+\.block,backgroundColor:)([\w$]+)\.v2\.surfaceCode(?=\},bleed:)/g,
    replacement: `$1__paseoPluginFill(${bp("tool-output")},$2.v2.surfaceCode)`,
    expect: 1,
  },
  {
    parts: ["tool-output"],
    label: "flat tool body",
    pattern: /(\.body,[\w$]+&&![\w$]+&&\{marginLeft:[\w$]+\.width\},![\w$]+&&\{backgroundColor:)([\w$]+)\.row\.outputBg(?=\},[\w$]+\.tone===)/g,
    replacement: `$1__paseoPluginFill(${bp("tool-output")},$2.row.outputBg)`,
    expect: 1,
  },
  {
    parts: ["tool-output"],
    label: "folded agent body fade",
    pattern: /(,[\w$]+=)([\w$]+)\.row\.outputBg(?=,[\w$]+=)/g,
    replacement: `$1__paseoPluginClear(${bp("tool-output")},$2.row.outputBg)`,
    expect: 1,
  },
  {
    parts: ["user-message"],
    label: "your message bubble",
    pattern: /(borderTopRightRadius:[\w$.]+,backgroundColor:)([\w$]+)\.userSurface/g,
    replacement: `$1__paseoPluginFill(${bp("user-message")},$2.userSurface)`,
    expect: 1,
  },
];

// --- genui -------------------------------------------------------------------
//
// genui keeps its identifiers through minification, and nearly every surface it paints
// is `theme.colors.surface1` or `surface2` as a `backgroundColor` (148 uses in 0.3.3,
// 145 of them a background). A component that reads `theme` from `useUiRuntime()` is
// handed a runtime whose two surface colours resolve through its part's variable;
// one that takes `theme` as a parameter rebinds it on entry. Either way the fill
// falls back to the original colour while the part is stock.

/** Components that read `theme` from `useUiRuntime()`, by the part their surfaces belong to. */
const GENUI_RUNTIME_COMPONENTS = {
  card: [],
  panels: [
    "Tabs", "Details", "Entity", "Metric", "Gauge", "Progress", "Chart", "SegmentedBar", "Steps", "Calendar",
    "CalendarHeatmap", "Tree", "Findings", "Dependencies", "Pipeline", "Waterfall", "Treemap", "Tests", "Diagram",
    "ImageSearch", "Gallery", "MapView", "Hotspots", "LoadedImageView", "Changes", "Commits", "PullRequest", "Threads",
    "Environments", "Acceptance", "Compare", "Transcript", "Provenance", "Timer", "Quiz", "Flashcards", "Walkthrough",
    "Plan", "Decision", "Estimate", "Board", "Roadmap", "Draft", "Sources", "Swatches",
  ],
  code: ["Code", "Snippet", "Diff", "Logs", "StackTrace", "Json"],
  tables: ["Table", "EditableTable"],
  inputs: [
    "Editor", "SmallButton", "Other", "Slider", "Stepper", "Toggle", "Choice", "Radio", "Checklist", "ListEditor",
    "Input", "TextArea", "OptionCards", "Button", "Form", "FollowUps",
  ],
  badges: ["Badge", "File"],
  "app-blocks": [],
  queue: [],
  callouts: ["Callout"],
} as const satisfies Record<PartKey<"genui">, readonly string[]>;

/** Components that take `theme` as a parameter, so it is rebound on entry. */
const GENUI_THEME_PARAM_COMPONENTS = {
  card: [],
  panels: ["NodeView", "EdgeView", "SequenceView"],
  code: ["BlockView", "Spans", "SourceFooter"],
  tables: [],
  inputs: [],
  badges: [],
  "app-blocks": [],
  queue: ["QueuePopover"],
  callouts: [],
} as const satisfies Record<PartKey<"genui">, readonly string[]>;

/**
 * Components with a surface fill that stay stock on purpose: error and loading lines
 * are status messages, and the gallery is a Paseo screen, not a reply in the chat.
 * `scripts/check-plugin-patches.mjs` reports any component that paints a surface and
 * is in neither list.
 */
export const GENUI_STOCK_COMPONENTS = ["ErrorLine", "LoadingPlaceholder", "GalleryBody", "GalleryExampleCard"] as const;

/** Every component whose surfaces this table moves to a part, with that part; Card also reaches `panels` at depth 1 and below. */
export const GENUI_COMPONENT_PARTS: ReadonlyMap<string, PartKey<"genui">> = new Map([
  ...[GENUI_RUNTIME_COMPONENTS, GENUI_THEME_PARAM_COMPONENTS].flatMap((byPart) =>
    (Object.entries(byPart) as Array<[PartKey<"genui">, readonly string[]]>).flatMap(([part, names]) =>
      names.map((name): [string, PartKey<"genui">] => [name, part]),
    ),
  ),
  ["Card", "card"],
  ["SpecBlockView", "card"],
  ["AppBlockView", "app-blocks"],
]);

/** Matches up to the next component's declaration, so a scoped anchor cannot run into another component. */
const WITHIN_COMPONENT = "(?:(?!function [A-Z])[^])*?";

const genuiRuntimePatches = (Object.entries(GENUI_RUNTIME_COMPONENTS) as Array<[PartKey<"genui">, readonly string[]]>).flatMap(
  ([part, names]) =>
    names.map(
      (name): PluginPatch<"genui"> => ({
        parts: [part],
        label: `${name} reads its surfaces through ${part}`,
        pattern: new RegExp(`(function ${name}\\([^)]*\\)\\{const\\{[^}]*\\}=)useUiRuntime\\(\\)`, "g"),
        replacement: `$1__paseoPluginRuntime(${gu(part)},useUiRuntime())`,
        expect: 1,
      }),
    ),
);

const genuiThemeParamPatches = (Object.entries(GENUI_THEME_PARAM_COMPONENTS) as Array<[PartKey<"genui">, readonly string[]]>).flatMap(
  ([part, names]) =>
    names.map(
      (name): PluginPatch<"genui"> => ({
        parts: [part],
        label: `${name} rebinds its theme for ${part}`,
        pattern: new RegExp(`(function ${name}\\(\\{[^{}]*\\btheme\\b[^{}]*\\}\\)\\{)`, "g"),
        replacement: `$1theme=__paseoPluginTheme(${gu(part)},theme);`,
        expect: 1,
      }),
    ),
);

export const GENUI_PATCHES: readonly PluginPatch<"genui">[] = [
  {
    parts: ["card", "panels"],
    label: "Card fill: outer at depth 0, inner below",
    pattern: /backgroundColor:([\w$]+)===0\?([\w$]+)\.colors\.surface1:\2\.colors\.surface2/g,
    replacement: `backgroundColor:$1===0?__paseoPluginFill(${gu("card")},$2.colors.surface1):__paseoPluginFill(${gu("panels")},$2.colors.surface2)`,
    expect: 1,
  },
  {
    parts: ["card"],
    label: "Card border: the outer card drops it when borderless",
    pattern: /borderColor:([\w$]+)\.colors\.border,backgroundColor:([\w$]+)===0\?/g,
    replacement: `borderColor:$2===0?__paseoPluginBorder(${gu("card")},$1.colors.border):$1.colors.border,backgroundColor:$2===0?`,
    expect: 1,
  },
  {
    parts: ["card"],
    label: "the building placeholder is an outer card",
    pattern: new RegExp(`(function SpecBlockView\\([^)]*\\)\\{${WITHIN_COMPONENT}backgroundColor:)([\\w$]+\\.colors\\.surface1)(?=,padding:16)`, "g"),
    replacement: `$1__paseoPluginFill(${gu("card")},$2)`,
    expect: 1,
  },
  {
    parts: ["app-blocks"],
    label: "the building-app placeholder",
    pattern: new RegExp(`(function AppBlockView\\([^)]*\\)\\{${WITHIN_COMPONENT}backgroundColor:)([\\w$]+\\.colors\\.surface1)(?=,padding:16)`, "g"),
    replacement: `$1__paseoPluginFill(${gu("app-blocks")},$2)`,
    expect: 1,
  },
  {
    parts: ["app-blocks"],
    label: "the app's frame",
    pattern: new RegExp(`(function AppBlockView\\([^)]*\\)\\{${WITHIN_COMPONENT}backgroundColor:)([\\w$]+\\.colors\\.surface1)(?=,padding:12,gap:6)`, "g"),
    replacement: `$1__paseoPluginFill(${gu("app-blocks")},$2)`,
    expect: 1,
  },
  {
    parts: ["app-blocks"],
    label: "the app's own card and muted colours",
    pattern: /(--card:\$\{)([\w$]+\.surface1)(\}[^]{0,40}--muted:\$\{)([\w$]+\.surface2)(\})/g,
    replacement: `$1__paseoPluginApp(${gu("app-blocks")},$2)$3__paseoPluginApp(${gu("app-blocks")},$4)$5`,
    expect: 1,
  },
  ...genuiRuntimePatches,
  ...genuiThemeParamPatches,
];

export const PLUGIN_PATCHES: PluginPatchTables = {
  "better-paseo": BETTER_PASEO_PATCHES,
  genui: GENUI_PATCHES,
};
