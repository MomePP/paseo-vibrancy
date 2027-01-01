/**
 * Every table/constant `patch_renderer`/`patch_index_html` need, ported from
 * the former paseo-repatch script (RENDERER_PATCHES etc.). The Python
 * script's comments on *why* each anchor looks the way it does are condensed
 * alongside the constant they document, since that script no longer exists.
 *
 * Fixed vs. the Python original, for every build this plugin produces: the
 * look is always glass / full scope / no oxocarbon palette swap (Paseo's own
 * theme picker stays live), so `STOCK_PALETTE`/`OXOCARBON_PALETTE` are not
 * ported.
 */

import { ANSI_COLOURS, PALETTE_COLOURS } from "../shared/ansi.ts";
import { UPDATE_BRIDGE_GLOBAL } from "../shared/update-bridge.ts";
import { FROST_BLUR_ATTRIBUTE, OPEN_FILES_IN_NEW_TAB_GLOBAL, SIDEBAR_EDGE_ATTRIBUTE, TOP_BAR_ATTRIBUTE, TOP_BAR_CARD_GAP, WINDOW_BUTTONS_ATTRIBUTE } from "../shared/vibrancy.ts";
import type { SidebarEdge, TopBar } from "../shared/vibrancy.ts";
import { PLUGIN_PATCHES } from "./plugin-patches.ts";
import { FLOATING_GROUPS, pluginLooksCss } from "./plugin-looks-css.ts";
import { PLUGIN_BUNDLE_HOOK, pluginSourcePrefix } from "./plugin-source.ts";
import { CUT_ATTRIBUTE, POPUP_MARK, POPUP_SEEN_KEYFRAMES, popupCutScript, popupSeenRule } from "./popup-cut.ts";

type TableReplacer = string | ((...match: string[]) => string);

export type RendererPatch = { label: string; old: string; replacement: string; expect: number };
/** A pattern that begins with a name begins with `(?<![\w$])`, or it takes seconds on the long encoded strings in the renderer. */
export type ReTableEntry = { label: string; pattern: RegExp; replacement: TableReplacer };
export type ExpectedReTableEntry = ReTableEntry & {
  expect: number;
};

// --- the look (fixed) -------------------------------------------------------
//
// Every React surface token goes to alpha 0 — left non-zero, a nested
// surface would composite its own tint on top of its already-opaque parent
// and stay visible instead of letting the window's own glass show through.
// Baked in as literal "0.0" text below to match Python's `str(0.0)`
// byte-for-byte, since SURFACE_PATCHES' replacement strings are
// pre-rendered rather than built with `{a}` at patch time.

// --- renderer: free length ---------------------------------------------------

// xterm's own default. Paseo never passes the option in its Terminal
// constructor, so flipping the default is what reaches the terminal —
// without it an rgba background composites against black and the pane stays
// opaque no matter what the theme says.
export const RENDERER_PATCHES: RendererPatch[] = [
  {
    label: "xterm allowTransparency",
    old: "allowTransparency:!1",
    replacement: "allowTransparency:!0",
    expect: 1,
  },
];

// React Navigation's DefaultTheme, which Paseo never switches to a dark
// variant — it paints `surface0` opaquely over the navigator and never sees
// it. That footprint is exactly the content pane. Full glass (the only scope
// this plugin ships) clears it entirely; PANE is a CSS var so a later live
// control can repaint the pane without a rebuild.
export const NAVIGATOR_BACKDROP = "background:'rgb(242, 242, 242)'";
export const PANE = '"var(--paseo-pane-bg, transparent)"';

// `surface0` is Paseo's dark-on-light inverse: the colour it paints *on top
// of* an opaque fill. Zeroing the token took those foregrounds with it
// (button labels, status glyphs, warning badge and highlight text), fixed by
// forcing them to the opaque inverse surface. A
// `surface0:t=>({color:t.colors.surface0})` entry
// in a backdrop lookup (the trailing scrim's EdgeFade) is a gradient
// fill, not ink: forced opaque it paints a solid band, so it is skipped.
export const SURFACE1_VAR = "var(--colors-surface1)";
export const INK_SURFACE0: ExpectedReTableEntry = {
  label: "readable surface0 foregrounds",
  pattern: /(?<!surface0:[A-Za-z_$][\w$]*=>\(\{)\bcolor:([A-Za-z_$][\w$]*)\.colors\.surface0\b/g,
  replacement: `color:"${SURFACE1_VAR}"`,
  expect: 7,
};

// Hover fills, unified onto one translucent overlay (`interactionHighlight`)
// instead of whichever opaque surface was nearest to hand — invisible
// against a theme whose surfaces sit close together, glaring against one
// whose don't. A sweep, not an anchor: inventory, only fails when the shape
// disappears entirely. A plain `hovered` counts only in a sidebar: elsewhere
// it is a control's own fill.
export const HOVER_HIGHLIGHT: ReTableEntry = {
  label: "subtle hover fills",
  pattern:
    /\b(?!backdrop)([a-zA-Z0-9]+Hover(?:ed)?|hovered(?=:\{backgroundColor:[\w$]+\.colors\.surfaceSidebarHover\b)):\{backgroundColor:([A-Za-z_$][\w$]*)\.colors\.(?:surface2|surfaceSidebarHover)\b/g,
  replacement: "$1:{backgroundColor:$2.colors.interactionHighlight",
};

// Opaque masks behind a row's trailing stats. On glass they show as a
// near-black slab, and over a hovered or selected row a mask in the row's
// own translucent fill doubles it. Made transparent; the title already
// truncates with an ellipsis before it collides.
export const BACKDROP_MASKS: ReTableEntry = {
  label: "clear row backdrop masks",
  pattern:
    /(backdrop(?:Surface(?:[0-9]|Hover|Selected)|SurfaceSidebar(?:Hover|Selected)?)):\{backgroundColor:[A-Za-z_$][\w$]*\.colors\.[a-zA-Z0-9]+/g,
  replacement: '$1:{backgroundColor:"transparent"',
};

// The scrim lookup, with `surface0` set to what shows behind a clear tab —
// PANE, since full scope has nothing underneath.
function scrimTable(pane: string): string {
  return (
    `{surface0:$1=>({color:${pane}}),` +
    "surface1:$1=>({color:$1.colors.surface1})," +
    "surface2:$1=>({color:$1.colors.surface2})," +
    'surfaceHover:$1=>({color:"transparent"}),' +
    'surfaceSelected:$1=>({color:"transparent"}),' +
    'surfaceSidebar:$1=>({color:"transparent"}),' +
    'surfaceSidebarHover:$1=>({color:"transparent"}),' +
    'surfaceSidebarSelected:$1=>({color:"transparent"})}'
  );
}

// The trailing-control scrim lookup table, one anchor for six lexically
// identical lookups. `surface0`'s entry is a gradient fill (not ink, so
// INK_SURFACE0 doesn't touch it). PANE is fixed (full scope, always), so the
// replacement is baked in here rather than built at patch time — this is the
// literal text the build fingerprint hashes, so a change to PANE or to
// the scrim shape has to show up here to invalidate a stale build. Sidebar-
// row tiers (`surfaceHover` and `surfaceSelected` in an overlay sidebar) go
// fully transparent; the kebab gets its own background instead
// (see KEBAB_CHIP) and the row's title fades itself out (see ROW_TITLE_CSS).
export const SCRIM_COLOURS: ExpectedReTableEntry = {
  label: "trailing scrim per caller",
  pattern:
    /\{surface0:([A-Za-z_$][\w$]*)=>\(\{color:[^{}]*\}\),surface1:\1=>\(\{color:[^{}]*\}\),surface2:\1=>\(\{color:[^{}]*\}\),surfaceHover:\1=>\(\{color:[^{}]*\}\),surfaceSelected:\1=>\(\{color:[^{}]*\}\),surfaceSidebar:\1=>\(\{color:[^{}]*\}\),surfaceSidebarHover:\1=>\(\{color:[^{}]*\}\),surfaceSidebarSelected:\1=>\(\{color:[^{}]*\}\)\}/g,
  replacement: scrimTable(PANE),
  expect: 1,
};

// Two kebabs (sidebar row, card), unpainted in stock because the wedge
// behind them did the work; given a background now that the wedge is
// transparent. The hover glass, like the row under it, not an opaque chip.
// The theme binding is borrowed from the hovered variant that follows each
// one.
export const KEBAB_CHIP_TOKEN = "interactionHighlight";
export const KEBAB_CHIP: ReTableEntry = {
  label: "kebab chip",
  pattern: /kebabButton:\{padding:2,borderRadius:4\},kebabButtonHovered:\{backgroundColor:([A-Za-z_$][\w$]*)\.colors\./g,
  replacement:
    `kebabButton:{padding:2,borderRadius:4,backgroundColor:$1.colors.${KEBAB_CHIP_TOKEN},uni__dependencies:[0]},` +
    "kebabButtonHovered:{backgroundColor:$1.colors.",
};

// A row's shortcut number, drawn over the end of its title while the shortcut
// modifier is held. Paseo gives it no test id for ROW_TITLE_CSS to find it by.
const ROW_SHORTCUT_ID = "paseo-vibrancy-row-shortcut";
export const ROW_SHORTCUT: ExpectedReTableEntry = {
  label: "row shortcut id",
  pattern: /(\{style:[\w$]+\.shortcutBadgeOverlay,)(pointerEvents:)/g,
  replacement: `$1testID:"${ROW_SHORTCUT_ID}",$2`,
  expect: 1,
};

// Paseo draws an archive button left of the kebab on a hovered row,
// over the diff stat. Stock fades the stat under the trailing scrim, which
// is transparent here (SCRIM_COLOURS), so the stat goes "hidden" while the
// button shows, as stock already does for the shortcut badge. Opacity
// only: nothing reflows on hover.
// The lookbehind keeps the leading identifier from being retried at every
// character of a long word run (quadratic otherwise).
export const ARCHIVE_HIDES_STAT: ExpectedReTableEntry = {
  label: "archive button hides diff stat",
  pattern:
    /(?<![\w$])([\w$]+)&&\(([\w$]+)=([\w$]+)\?"hidden":"visible"\);return\{trailingPresentation:\2,showKebab:([\w$]+),showArchiveButton:([^,(){}]+),/g,
  replacement: '$1&&($2=$3||($5)?"hidden":"visible");return{trailingPresentation:$2,showKebab:$4,showArchiveButton:$5,',
  expect: 1,
};

// Floating surfaces (menus, dialogs, comboboxes, hover cards, tooltips,
// toasts, the composer's autocomplete) share one look: the theme's `surface2`
// (oxocarbon base01) at 60% under a 24px blur, with no outline. They float
// over chat text, and the earlier white 8% fill left that text competing
// with their own. Hovered sidebar workspace rows and workspace tabs take the
// same fill (see TAB_GLASS); the hover glass (`interactionHighlight`, white
// 8% on dark themes) stays for other hover states and menu active rows.
//
// The user's message bubble, the composer and the pills above it (the diff
// stat chip) are frosted instead: the theme's `surface2` (oxocarbon base01)
// at 35%, darker than the hover white, so the surface stays see-through
// rather than a flat grey slab (a white tint read as opaque; 55% still too
// solid). The blur is 14px: at 5px, chat text scrolling under the composer
// and chips stayed legible as ghost letters behind muted placeholder and
// description text, and 10px still smeared word shapes through.
//
// All three are defined once on `:root` by FLOATING_SURFACES_CSS. Unistyles names a
// theme var by hyphenating the key (`--colors-interaction-highlight`); the
// fallbacks are the dark values. react-native-web passes a colour through
// untouched only when it starts with `var(`, so inline styles use the var.
const GLASS_FILL = "var(--paseo-glass-fill)";
const GLASS_BLUR = "blur(24px) saturate(1.4)";
const FROST_FILL = "var(--paseo-frost-fill)";
const FROST_BLUR = "var(--paseo-frost-blur)";
const OVERLAY_FILL = "var(--paseo-overlay-fill)";
const UNDER_PILLS_ATTRIBUTE = "data-pv-under-pills";

// Chromium composites a backdrop filter's result over the unblurred backdrop,
// and the wash under a floating surface is translucent, so crisp text shows
// through the blur. Ending the filter on this SVG filter (blurred backdrop
// over an opaque flood) leaves nothing unblurred underneath.
const SOLID_BACKDROP_ID = "paseo-vibrancy-solid-backdrop";
const SOLID_BLUR = `${GLASS_BLUR} url(#${SOLID_BACKDROP_ID})`;
const FLOATING_BLUR = "var(--paseo-floating-blur)";

// Workspace tabs and sidebar workspace rows share their states: hover (and
// the active tab of an unfocused pane) is the floating-surface fill, base01
// at 60%, so a hovered row matches the hover card it opens; the focused tab
// and the selected row are the glass selection (see SELECTION_FILLS), one
// clear step above it.
//
// A tab fades its label under the close button with an opaque scrim, which
// shows as a solid block on a glass fill. On touch screens Paseo has a mode
// without the scrim: the tab keeps constant room for the button at its end
// (`reserveCloseButtonSpace`).
//
// Paseo styles a tab through one `tabFill(backdrop)` keyed by the chip's
// surface token: `surfaceSelected` focused, `surfaceHover` hovered or active
// in an unfocused pane, and the `surfaceSidebar*` tokens on the Explorer's
// rail. Hover maps to the overlay fill on both rails; the focused tab keeps
// its selection token, which SELECTION_FILLS makes glass.
export const TAB_FILLS: ExpectedReTableEntry = {
  label: "glass tab fills",
  pattern: /(tabFill:([A-Za-z_$][\w$]*)=>\(\{backgroundColor:)([A-Za-z_$][\w$]*)\.colors\[\2\]/g,
  replacement: `$1"surfaceHover"===$2||"surfaceSidebarHover"===$2?"${OVERLAY_FILL}":$3.colors[$2]`,
  expect: 1,
};

export const TAB_GLASS: ExpectedReTableEntry[] = [
  {
    // `components/sidebar-surface.tsx` paints every row of the left sidebar and
    // the Explorer's trees: `surface0*` in an overlay or against a trailing
    // vertical bar, `sidebar*` otherwise.
    label: "overlay sidebar row hover",
    pattern: /((?:sidebar|surface0)Hover:\{backgroundColor:)[A-Za-z_$][\w$]*\.colors\.[\w$]+/g,
    replacement: `$1"${OVERLAY_FILL}"`,
    expect: 2,
  },
  {
    label: "tab keeps room for its close button",
    pattern: /(?<![\w$])(([\w$]+)=[\w$]+&&[\w$]+\.showCloseButton,[\w$]+=\2)&&[\w$]+(,[\w$]+=\2&&\()/g,
    replacement: "$1$3",
    expect: 1,
  },
  {
    // The 160px cap grows by the 18px that room adds, so a long title keeps the
    // text width stock gave it.
    label: "tab max width with close button",
    pattern: /(minTabWidth:[\w$]+,maxTabWidth:)([\w$]+)(?=\})/g,
    replacement: "$1$2+18",
    expect: 1,
  },
];

// Sidebar row meta line: branch, PR, checks, services and workspace labels
// all share one row, so a long branch and a label chip squeeze each other
// into `feature/ardu…` and `devel…`. The labels get a line of their own
// under the rest; the row itself only has a minHeight, so it grows to fit.
// `WorkspaceMetaLine`'s single `row` View becomes a column holding the
// original row (every item except labels) and one row
// per labels item, which is `leading` there so its chip inset lines up with
// the branch icon. Captures every minified name so the rewrite only touches
// the item map and the container style.
export const LABELS_LINE: ExpectedReTableEntry = {
  label: "workspace labels on their own line",
  pattern: new RegExp(
    String.raw`(\(0,([\w$]+)\.jsx\)\(([\w$]+),\{item:[\w$]+,hostBadge:([\w$]+),leading:0===[\w$]+\},[\w$]+\.kind\),[^;]*?:([\w$]+)=[\w$]+\[\d+\],([\w$]+)=)([\w$]+)\.map\(\5\)([^;]*;return [^;]*?\?\([\w$]+=\(0,\2\.jsxs\)\(([^,{}]+),\{style:)([\w$]+)\.row,children:\[\6,([\w$]+)\]\}\)`,
    "g",
  ),
  replacement:
    '$1$7.filter(__pv=>"labels"!==__pv.kind).map($5)$8{flexDirection:"column",gap:2,minWidth:0},' +
    'children:[(0,$2.jsxs)($9,{style:$10.row,children:[$6,$11]},"meta"),' +
    '...$7.filter(__pv=>"labels"===__pv.kind).map(__pv=>(0,$2.jsx)($9,{style:$10.row,children:(0,$2.jsx)($3,{item:__pv,hostBadge:$4,leading:!0})},__pv.kind))]})',
  expect: 1,
};

// Upstream's `canReplacePreview` (workspace-tabs/open-beside.ts) lets a file
// open replace the focused unmodified file tab. The guard reads a global at
// call time instead of baking the setting in, so the toggle is live: the client
// plugin sets the flag, and with the plugin off it is undefined, which leaves
// stock behaviour. The pattern captures the options ident so the replacement
// can rebuild the whole match as a plain string for the build fingerprint.
export const FILE_TAB_REUSE: ExpectedReTableEntry = {
  label: "file tab reuse guard",
  pattern: /"file"===([A-Za-z_$][\w$]*)\.nextTarget\.kind&&"file"===\1\.currentTarget\.kind&&/g,
  replacement: `"file"===$1.nextTarget.kind&&!globalThis.${OPEN_FILES_IN_NEW_TAB_GLOBAL}&&"file"===$1.currentTarget.kind&&`,
  expect: 1,
};

// Paseo's sidebar update card and its Updates settings share one updater,
// which asks the main process for stock Paseo. This gives that updater the
// plugin's port instead (`shared/update-bridge.ts`), so both offer, build and
// report the Vibrancy copy.
export const NATIVE_UPDATES: ExpectedReTableEntry = {
  label: "native update card",
  pattern:
    /(return ([A-Za-z_$][\w$]*)\|\|\(\2=\(0,[^(){}]+\([^(){}]+\)\.createDesktopAppUpdater\)\(\{port:)\{checkDesktopAppUpdate:[^,{}]+,installDesktopAppUpdate:[^,{}]+\}/g,
  replacement:
    `$1{checkDesktopAppUpdate:o=>${UPDATE_BRIDGE_GLOBAL}.check(o),` +
    `installDesktopAppUpdate:()=>${UPDATE_BRIDGE_GLOBAL}.install(p=>$2.setDownloadProgress(p))}`,
  expect: 1,
};

// Paseo's first check runs before plugins load, and the next is 30 minutes
// later, so a check waits for the port: up to two minutes in the background,
// five seconds when the user pressed Check.
export const UPDATE_BRIDGE_PREFIX = `var ${UPDATE_BRIDGE_GLOBAL}=globalThis.${UPDATE_BRIDGE_GLOBAL}=(function(){
var port=null,waiting=[],off="Updates come from this device's paseo-vibrancy plugin, which is not connected.";
return{
connect:function(p){port=p;waiting.splice(0).forEach(function(go){go()});return function(){if(port===p)port=null}},
check:function(options){
return(port?Promise.resolve():new Promise(function(go){waiting.push(go);setTimeout(go,options.intent==="manual"?5e3:12e4)})).then(function(){
return port?port.check(options):{hasUpdate:false,readyToInstall:false,downloading:false,currentVersion:null,latestVersion:null,body:null,date:null,errorMessage:off}})},
install:function(onProgress){return port?port.install(onProgress):Promise.resolve({installed:false,version:null,message:off,errorMessage:off})}}})();
`;

// Two places re-assert an opaque background after the window is constructed;
// either alone hides `transparent: true` completely. This is the runtime IPC
// push of the renderer's palette back to the main process — only
// `backgroundColor` is dropped; the main process ignores `appearance` and
// still reads `trafficLightOffsetY`.
export const WINDOW_CHROME_PAYLOAD: ExpectedReTableEntry = {
  label: "window chrome repaint",
  pattern: /\{backgroundColor:[A-Za-z_$][\w$]*,(appearance:[A-Za-z_$][\w$]*,trafficLightOffsetY:)/g,
  replacement: "{$1",
  expect: 1,
};

// Prepended to the bundle as `var`s ahead of the bundle's own first-line `var`,
// which both of Paseo's theme-factory closures can see.
// Terminal colours cannot use `__paseoAlpha`: the daemon's zod schema accepts
// only hex ("Must be a hex color"), and xterm reads an 8-digit hex alpha, so
// `__paseoClearHex` emits `#rrggbb00`. `__paseoSolidHex` strips that alpha again
// for the daemon, which composites a translucent background over a dark
// fallback and would report every theme as dark.
export const ALPHA_HELPER =
  'var __paseoAlpha=function(h,a){var v=String(h||"").replace("#","");' +
  "return v.length<6?h:" +
  '"rgba("+parseInt(v.slice(0,2),16)+", "+parseInt(v.slice(2,4),16)+", "' +
  '+parseInt(v.slice(4,6),16)+", "+a+")"};' +
  'var __paseoClearHex=function(h){var v=String(h||"").replace("#","");' +
  'return v.length<6?h:"#"+v.slice(0,6)+"00"};' +
  "var __paseoSolidHex=function(h){" +
  "return/^#[0-9a-f]{6}00$/i.test(h)?String(h).slice(0,7):h};\n";

export const PLUGIN_SOURCE_PREFIX = pluginSourcePrefix(PLUGIN_PATCHES);

// The four large-area surface tokens (surface0, background, sidebar,
// workspace), alpha 0 always.
// Patches the theme factories' *outputs*, not the palettes feeding them:
// `surface0` is also `primaryForeground` and `surface2` is `popover`/`input`/
// `muted`, so an alpha at the palette would make button text and popovers
// disappear too. Each anchor carries the key that follows it to survive a
// 20 MB bundle without colliding. `return` is part of the anchor so the
// `deriveBorderLadder({surface0:…` call, which reads the same key, is left
// opaque and the border ladder derives from the real colour.
export const SURFACE_PATCHES: ExpectedReTableEntry[] = [
  {
    label: "app surface fill",
    pattern: /return\{surface0:([A-Za-z_$][\w$]*)\.surface0,surface1:/g,
    replacement: "return{surface0:__paseoAlpha($1.surface0,0.0),surface1:",
    expect: 2,
  },
  {
    label: "app background + window dim",
    pattern: /background:([A-Za-z_$][\w$]*)\.surface0,popover:/g,
    replacement: "background:__paseoAlpha($1.surface0,0.0),popover:",
    expect: 2,
  },
  {
    label: "terminal background",
    pattern: /\{background:([A-Za-z_$][\w$]*)\.surface0,foreground:/g,
    replacement: "{background:__paseoClearHex($1.surface0),foreground:",
    expect: 2,
  },
  {
    label: "sidebar background",
    pattern: /surfaceSidebar:([A-Za-z_$][\w$]*)\.surfaceSidebar,surfaceSidebarHover:/g,
    replacement: "surfaceSidebar:__paseoAlpha($1.surfaceSidebar,0.0),surfaceSidebarHover:",
    expect: 2,
  },
  {
    // The dark factory reads surface1, the light one surface0.
    label: "workspace pane background",
    pattern: /surfaceWorkspace:([A-Za-z_$][\w$]*\.surface[01]),surfaceSegmentThumb:/g,
    replacement: "surfaceWorkspace:__paseoAlpha($1,0.0),surfaceSegmentThumb:",
    expect: 2,
  },
];

// Paseo sends `colors.terminal` to the daemon as the terminal's default colours;
// the daemon derives OSC 10/11 and COLORFGBG from them. The cleared `#rrggbb00`
// background would read as translucent there, so the daemon gets the opaque
// colour instead.
export const TERMINAL_DAEMON_BACKGROUND: ExpectedReTableEntry = {
  label: "terminal default colours for the daemon",
  pattern:
    /function ([A-Za-z_$][\w$]*)\(([A-Za-z_$][\w$]*)\)\{return\{foreground:\2\.foreground,background:\2\.background,cursor:\2\.cursor\}\}/g,
  replacement:
    "function $1($2){return{foreground:$2.foreground,background:__paseoSolidHex($2.background),cursor:$2.cursor}}",
  expect: 1,
};

// `MobilePanelOverlay` panels in the "overlay" presentation (compact window,
// desktop sidebar overlay) paint from `surface0`, which SURFACE_PATCHES
// clears, so the page showed through. Appends a solid wash-colour fill after
// `panelStyle`, whose own `backgroundColor` would win from anywhere earlier.
// The second style entry is `!docked&&(isLeft?{width,left}:{width,right})`, so
// `entry&&{...}` is `false` for a dock and the fill draws nothing there. The
// fill is inserted before the array's last entry (the panel's motion style).
export const OVERLAY_PANEL_FILL: ExpectedReTableEntry = {
  label: "overlay panel fill",
  pattern:
    /(?<![\w$])(([\w$]+)=![\w$]+&&\([\w$]+\?\{width:([\w$]+),left:-\3\}:\{width:\3,right:-\3\}\)[^;]{0,80};[^;?]{0,200}\?\([\w$]+=\[[\w$]+,\2,[\w$]+)(?=,[\w$]+(?:\.[\w$]+)?\])/g,
  replacement: '$1,$2&&{backgroundColor:"var(--paseo-wash-base)"}',
  expect: 1,
};

const SELECTION_ALPHA = 0.8;
// Dark themes select with about the hover fill's colour (oxocarbon: #29292a
// against #262626), so dark steps up a token to stay distinct.
const DARK_SELECTION_TOKEN = "surface3";

// The selected sidebar row is glass blended with what is behind it rather
// than an opaque slab. Paseo derives the selection from the sidebar colour
// (`surfaceSidebarSelected ?? derived.selected`); each theme factory names its
// scheme in its `deriveSurfaceStates` call, which tells dark from light.
//
// surfaceHover and surfaceSelected: Paseo derives both opaque from `surface0`
// (`derivePageSurfaceStates`). They colour hovered, pressed and selected rows,
// workspace tabs, the diff's active file header and the scrims and masks that
// match them. Hover becomes the factory's `interactionHighlight` glass.
// Selection is glassed like the sidebar's, one step above hover.
const PAGE_STATES = (scheme: "dark" | "light") =>
  new RegExp(
    String.raw`(derivePageSurfaceStates\)\(\{surface:([A-Za-z_$][\w$]*)\.surface0,foreground:[\w$.]+,scheme:"${scheme}"\}\),[^{}]*?deriveBorderLadder\)\(\{[^{}]*\}\);return\{[^{}]*?surfaceHover:)\2\.surfaceHover\?\?([\w$]+)\.hover,surfaceSelected:(\2\.surfaceSelected\?\?\3\.selected),(?=[^{}]*?interactionHighlight:("[^"]*"))`,
    "g",
  );
export const SELECTION_FILLS: ExpectedReTableEntry[] = [
  {
    label: "glass selection (dark)",
    pattern:
      /(deriveSurfaceStates\)\(([A-Za-z_$][\w$]*)\.surfaceSidebar,[\w$.]+,"dark"\),[\w$]+=\(0,[^;{}]*\.deriveBorderLadder\)\(\{[^{}]*\}\);return\{[^{}]*?surfaceSidebarSelected:)\2\.surfaceSidebarSelected\?\?[\w$]+\.selected,/g,
    replacement: `$1__paseoAlpha($2.${DARK_SELECTION_TOKEN},${SELECTION_ALPHA}),`,
    expect: 1,
  },
  {
    label: "glass selection (light)",
    pattern:
      /(deriveSurfaceStates\)\(([A-Za-z_$][\w$]*)\.surfaceSidebar,[\w$.]+,"light"\),[\w$]+=\(0,[^;{}]*\.deriveBorderLadder\)\(\{[^{}]*\}\);return\{[^{}]*?surfaceSidebarSelected:)(\2\.surfaceSidebarSelected\?\?[\w$]+\.selected),/g,
    replacement: `$1__paseoAlpha($3,${SELECTION_ALPHA}),`,
    expect: 1,
  },
  {
    label: "glass page hover and selection (dark)",
    pattern: PAGE_STATES("dark"),
    replacement: `$1$5,surfaceSelected:__paseoAlpha($2.${DARK_SELECTION_TOKEN},${SELECTION_ALPHA}),`,
    expect: 1,
  },
  {
    label: "glass page hover and selection (light)",
    pattern: PAGE_STATES("light"),
    replacement: `$1$5,surfaceSelected:__paseoAlpha($4,${SELECTION_ALPHA}),`,
    expect: 1,
  },
];

// The 14 ANSI colours, remapped rather than transliterated: lazygit/eza/etc.
// name ANSI slots rather than hex, so this alone decides how every TUI reads
// regardless of app-chrome theme. Applied when Terminal colours is Oxocarbon.
export const OXOCARBON_ANSI = `{${ANSI_COLOURS.map((name) => `${name}:"${PALETTE_COLOURS.oxocarbon[name]}"`).join(",")}}`;

export const STOCK_ANSI: ExpectedReTableEntry = {
  label: "oxocarbon ANSI",
  pattern: /\{red:"#e07070",green:"#5dba80".*?brightWhite:"#[0-9a-fA-F]{6}"\}/g,
  replacement: OXOCARBON_ANSI,
  expect: 1,
};

// Paseo draws diffs onto a <canvas>, but clears each painted region before
// filling it, so the canvas can be glass: its `surface`, `headerSurface` and
// `emptyBackground` all read the already-transparent `surface0`, and need no
// patch. Added and removed lines keep their own translucent tints. The header
// of the file under the pointer reads `surfaceHover`, which SELECTION_FILLS
// already makes the hover glass. The sticky file header
// is a separate canvas over the scrolling one; FLOATING_SURFACES_CSS gives
// that canvas the floating-surface fill and blur so code scrolling under it
// stays unreadable.
//
// On scroll the diff canvas keeps the rows still in view: it copies itself to
// a scratch canvas and draws the rows back shifted, with the default
// source-over. Opaque rows hide what was there; transparent ones stack on the
// old rows, so every scroll left ghost text. The canvas is cleared first.
export const DIFF_SCROLL_CLEAR: ExpectedReTableEntry = {
  label: "clear diff canvas before scroll",
  pattern:
    /(globalCompositeOperation="copy",[\w$]+\.drawImage\(([\w$]+)\.canvas,0,0\),\2\.context\.setTransform\(1,0,0,1,0,0\),)(?=[\w$]+>0\?\(\2\.context\.drawImage\(\2\.scratch,)/g,
  replacement: "$1$2.context.clearRect(0,0,$2.pixelWidth,$2.pixelHeight),",
  expect: 1,
};

const CARD_STYLE = `document.documentElement.getAttribute("${TOP_BAR_ATTRIBUTE}")==="card"`;

// Stock fills a box per line; card style rounds each run of added or removed
// lines into one block. A review comment sits in the lower part of its line's
// row, so it ends the run.
const DIFF_LINE_FILL = `((p,cell,column,x,width)=>{
const {context,row,y}=p;
if(!(${CARD_STYLE})||cell?.type!=="add"&&cell?.type!=="remove")return context.fillRect(x,y,width,row.height);
const joins=other=>other?.fileIndex===row.fileIndex&&other.cells?.[column]?.type===cell.type;
const before=p.model.rows[row.index-1];
const start=!joins(before)||before.reviewHeight>0,end=row.reviewHeight>0||!joins(p.model.rows[row.index+1]);
const top=y+(start?1:0),bottom=y+row.height-row.reviewHeight-(end?1:0),head=start?6:0,foot=end?6:0;
context.beginPath();
context.roundRect(x,top,width,bottom-top,[head,head,foot,foot]);
context.fill()})`;

/** Two boxes around the diff's canvas, as tall as the whole diff inside: TOP_BAR_CSS clips the code with them. */
export const DIFF_CODE_BOX: ExpectedReTableEntry = {
  label: "diff code box",
  pattern:
    /(style:([\w$]+),onMouseDown:[\w$]+,children:\[)(\(0,([\w$]+)\.jsx\)\("canvas",\{ref:[\w$]+,"data-testid":"git-diff-canvas",style:[\w$]+\}\)),/g,
  replacement: '$1(0,$4.jsx)("div",{"data-pv-diff-code":"",children:(0,$4.jsx)("div",{style:{height:$2.height},children:$3})}),',
  expect: 1,
};

export const DIFF_LINE_BLOCKS: readonly ExpectedReTableEntry[] = [
  {
    label: "diff line blocks",
    pattern:
      /(\.row\.cells\.forEach\(\(([\w$]+),([\w$]+)\)=>\{const ([\w$]+)=\3\*([\w$]+);if\(([\w$]+)\.context\.fillStyle=[\w$]+\(\2,\6\.palette\),)\6\.context\.fillRect\(\4,\6\.y,\5,\6\.row\.height\)/g,
    replacement: `$1${DIFF_LINE_FILL.replaceAll("$", "$$$$")}($6,$2,$3,$4,$5)`,
    expect: 1,
  },
  {
    // the next file's header card has a border of its own
    label: "no line under a diff file",
    pattern: /(\.expandedBodyBorderTop\)\([\w$]+\);)(null!==[\w$]+&&)/g,
    replacement: `$1!(${CARD_STYLE})&&$2`,
    expect: 1,
  },
];

// The canvas also draws each file header's fill, hover and bottom line, all
// square. In card style TOP_BAR_CSS draws them on the page's own header
// elements instead, and the canvas is left with the text. That style also
// changes the diff's width, so switching it repaints the canvas.
export const DIFF_HEADER_CARD: ExpectedReTableEntry = {
  label: "diff file header card",
  pattern:
    /(?<![\w$])([\w$]+\.fillStyle=[\w$]+\.activePath===[\w$]+\.path\?[\w$]+\.headerActiveSurface:[\w$]+\.headerSurface,[\w$]+\.fillRect\([^;]*?\.DIFF_FILE_HEADER_HEIGHT\),[\w$]+\.fillStyle=[\w$]+\.headerBorder,[\w$]+\.fillRect\([^;]*?\.DIFF_FILE_HEADER_HEIGHT-1,[\w$]+,1\));/g,
  replacement: `${CARD_STYLE}||($1);`,
  expect: 1,
};

/**
 * Paseo keeps a file's header at the top until the next file's is all the way
 * under it. Card headers are glass, so both names would show: in that style the
 * next header pushes the last one out instead.
 */
export const DIFF_HEADER_PUSH: ExpectedReTableEntry = {
  label: "diff file header makes way",
  pattern: /return (Math\.min\([\w$]+,(([\w$]+)\.bottom)\+\3\.headerHeight\))-(?=\3\.top\})/g,
  replacement: `return(${CARD_STYLE}?$2:$1)-`,
  expect: 1,
};

// Surfaces with no ARIA role or test id, reachable only at the style object:
// the browser pane's "Annotate element" card, the toast pill, the user's
// message bubble (stock `surface3`, a solid slab), the composer box (stock
// `surface1`) and its counterpart in the New workspace dialog (`surface2`),
// the composer pills (`composerPillStyles`, stock `surface1` with an opaque
// `surface2` hover, now the shared hover fill), the chat's scroll-to-bottom
// button (stock `surface2`), an expanded tool call in the chat
// (`surfaceHover`), the composer's autocomplete list (`surface1` with an
// outline, now glass and borderless) and the active row of menus, the
// autocomplete and comboboxes (opaque, now the hover glass).
export const GLASS_SURFACES: ExpectedReTableEntry[] = [
  {
    label: "glass annotate card",
    pattern: /(annotationCard:\{[^{}]*?backgroundColor:)[A-Za-z_$][\w$]*\.colors\.surface0/g,
    replacement: `$1"${OVERLAY_FILL}",backdropFilter:"${FLOATING_BLUR}"`,
    expect: 1,
  },
  {
    label: "glass toast pill",
    pattern: /(toast:\{[^{}]*?backgroundColor:)[A-Za-z_$][\w$]*\.colors\.surface0/g,
    replacement: `$1"${OVERLAY_FILL}",backdropFilter:"${FLOATING_BLUR}"`,
    expect: 1,
  },
  {
    label: "glass message bubble",
    pattern: /(bubble:\{backgroundColor:)[A-Za-z_$][\w$]*\.colors\.surface3(,borderRadius:[A-Za-z_$][\w$]*\.borderRadius\["2xl"\],borderTopRightRadius:)/g,
    replacement: `$1"${FROST_FILL}",backdropFilter:"${FROST_BLUR}"$2`,
    expect: 1,
  },
  {
    // The stock `borderAccent` outline stays, so the composer keeps an edge
    // against the frosted chat behind it.
    label: "glass composer",
    pattern:
      /(inputWrapper:\{flexShrink:1,flexDirection:"column",gap:[^,{}]+,backgroundColor:)[A-Za-z_$][\w$]*\.colors\.surface1(,borderWidth:[^,{}]+)/g,
    replacement: `$1"${FROST_FILL}",backdropFilter:"${FROST_BLUR}"$2`,
    expect: 1,
  },
  {
    label: "glass setup dialog composer",
    pattern: /(composerInputWrapper:\{backgroundColor:)[A-Za-z_$][\w$]*\.colors\.surface2/g,
    replacement: `$1"${FROST_FILL}",backdropFilter:"${FROST_BLUR}"`,
    expect: 1,
  },
  {
    label: "glass composer pill",
    pattern:
      /(body:\{flexDirection:"row",alignItems:"center",gap:([A-Za-z_$][\w$]*)\.spacing\[2\],minHeight:[\w$]+,paddingHorizontal:\2\.spacing\[3\],paddingVertical:\2\.spacing\[1\],borderRadius:\2\.borderRadius\["2xl"\],borderWidth:\2\.borderWidth\[1\],borderColor:\2\.colors\.borderAccent,backgroundColor:)\2\.colors\.surface1(,uni__dependencies:\[0\]\},bodyActive:\{backgroundColor:)\2\.colors\.surface2/g,
    replacement: `$1"${FROST_FILL}",backdropFilter:"${FROST_BLUR}"$3"${GLASS_FILL}"`,
    expect: 1,
  },
  {
    // Marks a chat that keeps room free under its last line for the pills, so
    // the mask can end above them without cutting that line. A :has() on the
    // chat's parent instead made scrolling restyle half as much again.
    label: "chat under the composer pills",
    pattern:
      /(bottomOverlayInset:([A-Za-z_$][\w$]*)=0,isMobileBreakpoint:(?:(?!__d\()[\s\S]){0,40000}?"data-testid":"agent-chat-scroll",)/g,
    replacement: `$1"${UNDER_PILLS_ATTRIBUTE}":$2?"":void 0,`,
    expect: 1,
  },
  {
    label: "glass scroll-to-bottom button",
    pattern: /(scrollToBottomButton:\{width:48,height:48,borderRadius:24,backgroundColor:)[A-Za-z_$][\w$]*\.colors\.surface2/g,
    replacement: `$1"var(--paseo-frost-float-fill, ${FROST_FILL})",backdropFilter:"${FROST_BLUR}"`,
    expect: 1,
  },
  {
    label: "glass expanded tool call",
    pattern: /(pressableExpanded:\{backgroundColor:)[A-Za-z_$][\w$]*\.colors\.surfaceHover/g,
    replacement: `$1"${FROST_FILL}",backdropFilter:"${FROST_BLUR}"`,
    expect: 1,
  },
  {
    label: "glass autocomplete list",
    pattern:
      /(container:\{flexShrink:1,minHeight:\d+,backgroundColor:)([A-Za-z_$][\w$]*)\.colors\.surface1,borderWidth:\2\.borderWidth\[1\](,borderColor:\2\.colors\.borderAccent,borderRadius:\2\.borderRadius\.lg,overflow:"hidden")/g,
    replacement: `$1"${OVERLAY_FILL}",backdropFilter:"${FLOATING_BLUR}",borderWidth:0$3`,
    expect: 1,
  },
  {
    label: "glass menu active row",
    pattern: /(,itemActive:\{backgroundColor:)([A-Za-z_$][\w$]*)\.colors\.surface2\b/g,
    replacement: "$1$2.colors.interactionHighlight",
    expect: 2,
  },
  {
    label: "glass combobox active row",
    pattern: /(comboboxItemActive:\{backgroundColor:)([A-Za-z_$][\w$]*)\.colors\.surfaceSelected\b/g,
    replacement: "$1$2.colors.interactionHighlight",
    expect: 1,
  },
];

// The lines under and over the panels' header rows. Their 1px stays, so nothing
// moves. The lines between split panes stay visible: with no fill of their own,
// nothing else tells two glass panes apart. `SIDEBAR_EDGE_CSS` styles the
// sidebars' edges.
export const CLEAR_LINES: readonly ExpectedReTableEntry[] = [
  {
    label: "clear screen header line",
    pattern:
      /(justifyContent:"space-between",borderBottomWidth:([A-Za-z_$][\w$]*)\.borderWidth\[1\],borderBottomColor:)\2\.colors\.border(,userSelect:"none")/g,
    replacement: '$1"transparent"$3',
    expect: 1,
  },
  {
    label: "clear settings sidebar line",
    pattern:
      /(justifyContent:"center",borderBottomWidth:1,borderBottomColor:)[A-Za-z_$][\w$]*\.colors\.border(,userSelect:"none")/g,
    replacement: '$1"transparent"$2',
    expect: 1,
  },
  {
    label: "clear tab strip line",
    pattern:
      /(tabsContainer:\{minWidth:0,height:[^{},]+\.WORKSPACE_SECONDARY_HEADER_HEIGHT,borderBottomWidth:1,borderBottomColor:)[A-Za-z_$][\w$]*\.colors\.border\b/g,
    replacement: '$1"transparent"',
    expect: 1,
  },
  {
    label: "clear Explorer tab line",
    pattern: /(tabRailDivider:\{[^{}]*,backgroundColor:)[A-Za-z_$][\w$]*\.colors\.border\b/g,
    replacement: '$1"transparent"',
    expect: 1,
  },
  {
    label: "clear pane toolbar line",
    pattern:
      /(toolbar:\{height:[^{},]+\.WORKSPACE_SECONDARY_HEADER_HEIGHT,backgroundColor:[^{},]+,borderBottomWidth:1,borderBottomColor:)[A-Za-z_$][\w$]*\.colors\.border\b/g,
    replacement: '$1"transparent"',
    expect: 1,
  },
  {
    label: "clear Commits line",
    pattern:
      /(container:\{maxHeight:"50%",flexShrink:1,minHeight:0,borderTopWidth:([A-Za-z_$][\w$]*)\.borderWidth\[1\],borderTopColor:)\2\.colors\.border\b/g,
    replacement: '$1"transparent"',
    expect: 1,
  },
];

const TOP_ROW_DROP = "var(--paseo-top-row-drop, 0px)";

// Parts of the window's top line the stylesheet has no test id for: the
// sidebar's row, and the two sidebar toggles, which are drawn over the window
// rather than in a row.
export const TOP_ROW_DROPS: readonly ExpectedReTableEntry[] = [
  {
    label: "sidebar top row drop",
    pattern: /(desktopChromeRow:\{position:"relative",height:)([^{},]+\.HEADER_INNER_HEIGHT),/g,
    replacement: `$1"calc("+$2+"px + ${TOP_ROW_DROP})",paddingTop:"${TOP_ROW_DROP}",`,
    expect: 1,
  },
  {
    label: "sidebar toggle drop",
    pattern: /(windowSidebarToggle:\{position:"absolute",top:)1,/g,
    replacement: `$1"calc(1px + ${TOP_ROW_DROP})",`,
    expect: 1,
  },
  {
    label: "Explorer toggle drop",
    pattern: /(titlebarSlot:\{position:"absolute",top:)0,right:([A-Za-z_$][\w$]*\.spacing\[1\]),/g,
    replacement: `$1"${TOP_ROW_DROP}",right:"calc("+$2+"px + ${TOP_ROW_DROP})",`,
    expect: 1,
  },
];

/** The composer's space below it, in line with the card look's other bottom cards. Its dock has no test id. */
export const COMPOSER_GAP: ExpectedReTableEntry = {
  label: "composer bottom gap",
  pattern: /(composer:\{width:"100%",flexShrink:1,paddingBottom:)([A-Za-z_$][\w$]*\.spacing\[4\]),/g,
  replacement: '$1"var(--paseo-bottom-card-gap, "+$2+"px)",',
  expect: 1,
};

// --- terminal metrics --------------------------------------------------------

// In the terminal chunk the font resolvers are reached through a module
// lookup (`r(d[N])`), not a bound name.
const RESOLVERS = String.raw`[A-Za-z_$][\w$]*\([A-Za-z_$][\w$]*\[\d+\]\)`;

// The constructor keys from cursorStyle to lineHeight as one anchor, unique
// in the bundle. `$1`/`$2` assert the size pair uses the same resolver
// module and settings as the family pair; whatever keys sit between fontSize
// and lineHeight are captured as `$3` and carried through as-is.
export const TERMINAL_METRICS = new RegExp(
  String.raw`cursorStyle:"bar",fontFamily:\(0,(${RESOLVERS})\.resolveTerminalFontFamily\)\(([A-Za-z_$][\w$]*)\.fontFamily\),fontSize:\(0,\1\.resolveTerminalFontSize\)\(\2\.fontSize\),((?:[A-Za-z_$][\w$]*:(?:\{[^{}]*\}|[^,{}()]+),)*?)lineHeight:1,`,
);

// A settings-sync effect reassigns `options.fontFamily`/`options.fontSize`
// from the same resolvers whenever the font settings change, silently
// undoing the constructor patch. Both sites have to agree.
export const TERMINAL_METRICS_SYNC = new RegExp(
  String.raw`\.options\.fontFamily=\(0,(${RESOLVERS})\.resolveTerminalFontFamily\)\(([A-Za-z_$][\w$]*)\.fontFamily\),([A-Za-z_$][\w$]*)\.options\.fontSize=\(0,\1\.resolveTerminalFontSize\)\(\2\.fontSize\)`,
);

// --- index.html ---------------------------------------------------------------

// The CSS flash guard: `html, body` painted the dark surface colour under a
// prefers-color-scheme media query so the window isn't white for the few
// frames before React mounts. It sits beneath the whole React tree and above
// the transparent window, so no amount of alpha in the theme reaches past it
// while it stays opaque — which is why the live tint wash lives here rather
// than in the React tree. The whole dark-only block is replaced: a wash inside
// it left light mode as bare glass, showing whatever sits behind the window,
// and left `--paseo-wash-base` (the solid surfaces' fill) undefined. `html` is
// dropped from the selector: an alpha on both elements composites with itself.
export const HTML_FLASH_GUARD =
  /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*html,\s*body\s*\{\s*background-color:\s*#([0-9a-fA-F]{6});\s*\}\s*\}/;

// The wash itself: a CSS `color-mix` against `--paseo-tint` (default 0.85,
// matching VIBRANCY_DEFAULTS.tint) rather than a baked-in rgba, so the tint
// changes live. Before React sets `--colors-surface1`, the fallback is the
// pre-paint colour of each mode: `$1`, the hex Paseo shipped, for dark, and
// white, as pv.js and stock Paseo use, for light.
export const HTML_WASH_REPLACEMENT =
  "body { --paseo-wash-base: var(--colors-surface1, #ffffff); background-color: color-mix(in srgb, var(--paseo-wash-base) calc(var(--paseo-tint, 0.85) * 100%), transparent); }\n" +
  "      @media (prefers-color-scheme: dark) { body { --paseo-wash-base: var(--colors-surface1, #$1); } }";

const FROST_TONE = "var(--colors-surface2, #262626) 35%";

const SCROLL_FADE = "24px";

// The diff is left out: its file header sticks to the top edge and would fade.
const FADED_SCROLLERS = [
  "sidebar-project-workspace-list-scroll",
  "sidebar-status-list-scroll",
  "agent-chat-scroll",
  "changes-file-tree",
  "file-explorer-tree-scroll",
  "settings-sidebar-scroll-body",
  "settings-detail-scroll-body",
  "settings-list-scroll-body",
  "plugins-scroll",
  "plugin-page",
]
  .map((id) => `[data-testid="${id}"]`)
  .join(",\n      ");

// The bar of pills lies over the chat's last 42px: 32 for the pills, 10 under them.
const PILL_BAR_HEIGHT = "42px";

const MESSAGE_CUT = '[data-testid="user-message-preview-control"]';

// The main panel's first row, split or not, so what hangs from it paints under
// the tabs and the chat after it. Settings has the same row but no workspace
// title, so it is left out.
const WORKSPACE_TITLE_ROW = '[data-testid="composer-dock-header"]:has([data-testid="workspace-header-title"])';
const EXPLORER = '[data-testid="workspace-explorer-sidebar"]';
const TITLE_SIBLINGS = '[data-testid="composer-dock-header"] ~ *';
// Between stacked panes the separator lies flat, so its orientation is horizontal.
const UNDER_A_STACKED_PANE = '[data-testid="workspace-split-resize-handle"]:has(> [aria-orientation="horizontal"]) + *';
const TOP_TAB_ROW = `[data-testid="workspace-tabs-row"]:not(${EXPLORER} *, ${UNDER_A_STACKED_PANE} *)`;
const topBar = (value: TopBar) => `:root[${TOP_BAR_ATTRIBUTE}="${value}"]`;
/** Paseo keeps the "+" inside this scroller only while the tabs fit, so this matches fitted rows only. */
const FITTED_TABS = '[data-testid="workspace-tabs-scroll"]:has([data-testid="workspace-new-tab-button"])';
const SCROLLING_TABS = '[data-testid="workspace-tabs-scroll"]:not(:has([data-testid="workspace-new-tab-button"]))';
const PASEO_HEADER_ROW = "36px";
const CARD_GAP = `${TOP_BAR_CARD_GAP}px`;
/** Each kind of tab's own toolbar row. A browser tab's address row is left out: it has no test id and keeps its line. */
const LAST_TOOLBAR_ROWS = ["changes-header", "files-pane-header", "pr-pane-toolbar", "file-panel-bar", "commit-diff-header"]
  .map((id) => `[data-testid="${id}"]`)
  .join(", ");

const COMMITS = 'div:has(> [data-testid="commits-section-header"])';
/** Rows Paseo fills from edge to edge under the pointer or when open. The last is the row a file is named in. */
const EXPLORER_ROWS = `:is(
        [data-testid^="diff-folder-"][data-testid$="-toggle"],
        [data-testid^="diff-tree-file-"][data-testid$="-toggle"],
        [data-testid^="file-explorer-row-"]:not([data-testid$="-name"]),
        [data-testid^="file-filter-row-"]:not([data-testid$="-name"]),
        [data-testid^="commit-row-"],
        [data-testid="pr-pane-check-row"],
        :has(> [data-testid="file-explorer-draft-row"])
      )`;
const DIFF = '[data-testid="git-diff-canvas-root"]';
/** Paseo's box for each file in view, laid over the canvas from the file's header to its last line. */
const DIFF_FILE = `${DIFF} div:has(> [data-diff-header])`;
const DIFF_HEADER = "30px";
const CARD_SURFACE = `border: 1px solid var(--colors-border-accent);
        border-radius: 12px;
        background: var(--paseo-card-fill);
        box-shadow: 0 2px 10px rgb(0 0 0 / 0.18);`;

const TOP_BAR_CSS = `
      ${topBar("fade")} :is(${WORKSPACE_TITLE_ROW}, ${EXPLORER})::before {
        content: "";
        position: absolute;
        z-index: -1;
        inset: 0 0 auto;
        height: 168px;
        pointer-events: none;
        /* black, by how light the theme's text is: strong in dark themes,
           faint in light ones */
        background: oklch(from var(--colors-foreground, #fafafa) 0 0 0 / calc(l * 0.5 - 0.06));
        mask-image: linear-gradient(to bottom, #000, rgb(0 0 0 / 0.74) 26%, rgb(0 0 0 / 0.38) 55%, rgb(0 0 0 / 0.11) 80%, transparent);
      }
      ${topBar("card")} :is(${WORKSPACE_TITLE_ROW}, ${EXPLORER})::before {
        content: "";
        position: absolute;
        z-index: -1;
        top: 4px;
        left: 4px;
        right: 4px;
        pointer-events: none;
        ${CARD_SURFACE}
      }
      ${topBar("card")} ${WORKSPACE_TITLE_ROW}::before {
        bottom: calc(-2px - ${PASEO_HEADER_ROW});
      }
      /* The top line drops on every screen, with a card or without, to stay level
         with the window buttons. It drops by padding inside each row's drag surface, so
         the window can still be dragged by its top edge. */
      ${topBar("card")} {
        --paseo-top-row-drop: ${CARD_GAP};
        /* the sidebar's bottom, the composer and Commits all end on this line */
        --paseo-bottom-card-gap: 8px;
      }
      ${topBar("card")} :is([data-testid="composer-dock-header"], [data-testid="new-workspace-header"]) > div > div:has(> [data-window-drag-region]) {
        padding-top: ${CARD_GAP};
      }
      /* focus mode has no title row: the tabs are the top line */
      ${topBar("card")} ${TOP_TAB_ROW}:not(${TITLE_SIBLINGS} *) {
        height: calc(${PASEO_HEADER_ROW} + ${CARD_GAP});
        padding-top: ${CARD_GAP};
      }
      /* These bring the nearest tab or button on each side to ${CARD_GAP} from the
         card. They differ because Paseo pads each row differently. */
      ${topBar("card")} ${WORKSPACE_TITLE_ROW} > div > div > :last-child {
        margin: 0 -2px 0 4px;
      }
      /* without macOS's window buttons, the sidebar toggles are in this row,
         pulled 8px past its padding */
      ${topBar("card")} ${WORKSPACE_TITLE_ROW} > div > div > :last-child:has([data-testid="menu-button"]) {
        margin-left: 6px;
      }
      ${topBar("card")} ${WORKSPACE_TITLE_ROW} > div > div > :last-child:has([data-testid="workspace-explorer-toggle"]) {
        margin-right: 6px;
      }
      /* Windows' window buttons, which Paseo draws: still flush with the
         window's corner, with their icons level with the row */
      ${topBar("card")} [data-testid="desktop-window-controls"] {
        height: calc(${PASEO_HEADER_ROW} - 1px + ${CARD_GAP});
      }
      ${topBar("card")} [data-testid="desktop-window-controls"] > * > * {
        padding-top: ${CARD_GAP};
      }
      ${topBar("card")} ${TITLE_SIBLINGS} ${TOP_TAB_ROW} {
        margin: 0 5px ${CARD_GAP} 4px;
      }
      ${topBar("card")} ${EXPLORER} > div:first-child {
        padding: ${CARD_GAP} ${CARD_GAP} 0 4px;
      }
      /* Windows: Paseo already reserves the window buttons' width. A :has() on
         the root for them would restyle the whole page on every change. */
      ${topBar("card")}[${WINDOW_BUTTONS_ATTRIBUTE}="page"] ${EXPLORER} > div:first-child {
        padding-right: 0;
      }
      /* Paseo sizes tabs from the panel's width, not the row's, so it misses
         the card's insets. Drop the padding after the "+" and let the tabs
         shrink, so the "+" is not clipped. */
      ${topBar("card")} ${FITTED_TABS} > div {
        flex-shrink: 1;
        padding-right: 0;
      }
      ${topBar("card")} ${FITTED_TABS} > div > div {
        min-width: 0;
      }
      ${topBar("card")} ${FITTED_TABS} > div > :last-child {
        padding-right: 0;
        /* Paseo's focus ring, drawn inside the "+" as there is no room around it */
        --focus-outline-offset: -2px;
      }
      ${topBar("card")} ${FITTED_TABS} [data-testid^="workspace-tab-"] {
        min-width: 0;
        max-width: 100%;
      }
      ${topBar("card")} ${EXPLORER} :is([data-testid="changes-repository-header"], ${LAST_TOOLBAR_ROWS}) {
        margin-inline: 4px 5px;
      }
      ${topBar("card")} ${EXPLORER} :is(${LAST_TOOLBAR_ROWS}) {
        margin-bottom: 4px;
      }
      /* The card ends at the open tab's last toolbar row. Hidden tabs stay
         mounted, but an element that is not displayed cannot be an anchor. A
         tab with no toolbar leaves the card one row tall. */
      ${EXPLORER} :is(${LAST_TOOLBAR_ROWS}) {
        anchor-name: --paseo-top-bar-end;
      }
      ${topBar("card")} ${EXPLORER}::before {
        bottom: anchor(--paseo-top-bar-end bottom, calc(100% - ${PASEO_HEADER_ROW} - ${CARD_GAP} - 2px));
      }
      ${topBar("card")} :is([data-testid="sidebar-footer"], ${COMMITS}) {
        ${CARD_SURFACE}
      }
      /* in line with the workspace rows and better-paseo's tasks card */
      ${topBar("card")} [data-testid="sidebar-footer"] {
        margin: 0 8px var(--paseo-bottom-card-gap);
      }
      /* in line with the Explorer's top card; its rows are clipped to the corners */
      ${topBar("card")} ${COMMITS} {
        margin: 0 4px var(--paseo-bottom-card-gap);
        overflow: hidden;
      }
      /* rounded like the workspace rows, and as wide as the Explorer's cards */
      ${topBar("card")} ${EXPLORER} ${EXPLORER_ROWS} {
        margin-inline: 4px;
        border-radius: 8px;
        /* a folder row's parent clips a ring drawn outside it */
        --focus-outline-offset: -2px;
      }
      /* in line with the title's card */
      ${topBar("card")} ${DIFF} {
        margin-inline: 4px 5px;
      }
      /* The fill goes under the canvas, which draws the header's text. Only
         without a z-index of its own can the file's box let it through. */
      ${topBar("card")} ${DIFF_FILE} {
        z-index: auto !important;
      }
      ${topBar("card")} ${DIFF_FILE}::before {
        content: "";
        display: block;
        position: sticky;
        z-index: 0;
        top: 0;
        height: ${DIFF_HEADER};
        /* the last 2px keep it clear of the code */
        clip-path: inset(0 0 2px round 8px);
        background: var(--paseo-card-fill);
      }
      ${topBar("card")} ${DIFF} [data-diff-header] {
        z-index: 3;
        margin-top: -${DIFF_HEADER};
      }
      ${topBar("card")} ${DIFF} [data-diff-header]::after {
        content: "";
        position: absolute;
        inset: 0 0 2px;
        border: 1px solid var(--colors-border-accent);
        border-radius: 8px;
        pointer-events: none;
      }
      ${topBar("card")} ${DIFF} [data-diff-header]:hover::after {
        background: var(--colors-surface-hover);
      }
      /* No code may pass under the header at the top, or the header could not
         be glass. So the code is in a box that sticks below that header and
         clips it, and moves inside the box as the diff scrolls. Only sticky
         positions, transforms and opacity are safe here: the browser scrolls
         ahead of the page, and anything else would trail by a frame. */
      [data-pv-diff-code], [data-pv-diff-code] > div {
        display: contents;
      }
      ${topBar("card")} ${DIFF} [data-testid="git-diff-scroll"] {
        container-type: size;
      }
      ${topBar("card")} [data-pv-diff-code] {
        display: block;
        position: sticky;
        z-index: 1;
        top: ${DIFF_HEADER};
        height: calc(100cqh - ${DIFF_HEADER});
        overflow: clip;
        pointer-events: none;
      }
      @keyframes paseo-diff-code-scroll {
        to { transform: translateY(calc(100cqh - 100%)); }
      }
      ${topBar("card")} [data-pv-diff-code] > div {
        display: block;
        position: absolute;
        inset: -${DIFF_HEADER} 0 auto;
        animation: paseo-diff-code-scroll linear both;
        animation-timeline: scroll();
      }
      /* Paseo has two more canvases, for the text of the header at the top and
         of the next one. Each shows once the top of its header's text is
         clipped with the code: sooner, the text would be drawn twice. Without anything to scroll there is no
         timeline, and the first file's is the one to show. */
      @keyframes paseo-diff-header-text {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      ${topBar("card")} ${DIFF} [data-diff-sticky-header-path] {
        /* Paseo puts the text of the header at the top over review comments; the card itself is under them */
        z-index: 2 !important;
        view-timeline: --paseo-diff-file block;
      }
      ${topBar("card")} ${DIFF} [data-diff-sticky-header-path] canvas {
        background: none;
        backdrop-filter: none;
        animation: paseo-diff-header-text linear both;
        animation-timeline: --paseo-diff-file;
        animation-range: exit-crossing -23px exit-crossing -22px;
      }
      ${topBar("card")} ${DIFF} [data-testid^="git-diff-sticky-header-"][data-testid$="1"] {
        opacity: 0;
      }`;

const sidebarEdge = (value: SidebarEdge) => `:root[${SIDEBAR_EDGE_ATTRIBUTE}="${value}"]`;
/** At phone width the shell has another test id, and its sidebars cover the window, with no edge to mark. */
const DOCKED = '[data-testid="wide-shell"]';
/** Settings draws its edge as its own right border; the left sidebar's and the Explorer's are lines laid over them. */
const SETTINGS_SIDEBAR = `${DOCKED} [data-testid="settings-sidebar"]`;
const DOCK_LINE = `${DOCKED} [data-testid^="dock-divider-"]`;
const LEFT_SIDEBARS = `:is(${DOCKED} :has(> [data-testid="sidebar-footer"]), ${SETTINGS_SIDEBAR})`;
const FADED_LINE = "linear-gradient(to bottom, transparent, var(--colors-border) 30%, var(--colors-border) 70%, transparent)";
/** Zero at the edge, so the shade meets the main panel without a step; the stops ease it in and out. */
const edgeShade = (direction: "to left" | "to right") =>
  `linear-gradient(${direction}, transparent, ${[16, 50, 84, 100]
    .map((percent, index) => `color-mix(in srgb, var(--paseo-edge-shade) ${percent}%, transparent) ${(index + 1) * 16}px`)
    .join(", ")})`;

const SIDEBAR_EDGE_CSS = `
      :is(${sidebarEdge("shade")}, ${sidebarEdge("none")}) ${SETTINGS_SIDEBAR} {
        border-right-color: transparent;
      }
      :is(${sidebarEdge("shade")}, ${sidebarEdge("none")}) ${DOCK_LINE} {
        background: none;
      }
      ${sidebarEdge("shade")} {
        /* black, by how light the theme's text is, as the top bar's fade */
        --paseo-edge-shade: oklch(from var(--colors-foreground, #fafafa) 0 0 0 / calc(l * 0.3));
      }
      ${sidebarEdge("shade")} ${LEFT_SIDEBARS} {
        /* from the border's outer edge: from the padding it would repeat into the border */
        background-origin: border-box;
        background-image: ${edgeShade("to left")};
      }
      ${sidebarEdge("shade")} ${DOCKED} ${EXPLORER} {
        background-image: ${edgeShade("to right")};
      }
      ${sidebarEdge("ends")} ${SETTINGS_SIDEBAR} {
        border-image: ${FADED_LINE} 1;
      }
      ${sidebarEdge("ends")} ${DOCK_LINE} {
        background: ${FADED_LINE};
      }`;

const testIdStarts = (...ids: string[]) => `:is(${ids.map((id) => `[data-testid^="${id}"]`).join(", ")})`;
/** Docked only, and with a mouse: otherwise the kebab always shows, and Paseo keeps room for it beside the title. */
const WORKSPACE_ROW = `${DOCKED} ${testIdStarts("sidebar-workspace-row-")}`;
const ROW_TITLE = testIdStarts("sidebar-workspace-title-");
const ROW_ARCHIVE = testIdStarts("sidebar-workspace-archive-button-");
/** Drawn over the row's end. The kebab shows alone while its menu is open and the pointer has left the row. */
const ROW_CONTROLS = testIdStarts("sidebar-workspace-kebab-", "workspace-archive-pending-indicator", ROW_SHORTCUT_ID);
const ROW_COUNTS = testIdStarts(
  "sidebar-workspace-diff-stat",
  "sidebar-workspace-timestamp",
  "sidebar-workspace-waiting-count-",
  "sidebar-workspace-heartbeat-count-",
);

const ROW_TITLE_CSS = `
      /* Paseo hides the end of a row under its controls with an opaque scrim,
         which shows as a solid block on glass, so the title fades itself out
         instead. 22px is one control, 48px the archive button and the kebab. */
      @media (hover: hover) and (pointer: fine) {
        ${WORKSPACE_ROW} :has(> ${ROW_TITLE}) {
          container-type: inline-size;
        }
        ${WORKSPACE_ROW}:has(${ROW_ARCHIVE}) {
          --paseo-row-end: 48px;
        }
        ${WORKSPACE_ROW}:has(${ROW_CONTROLS}) ${ROW_TITLE} {
          mask-image: linear-gradient(to right, #000 calc(100cqw - var(--paseo-row-end, 22px) - 24px), transparent calc(100cqw - var(--paseo-row-end, 22px)));
        }
        ${WORKSPACE_ROW}:has(${ROW_CONTROLS}) ${ROW_COUNTS} {
          opacity: 0;
        }
      }`;

// Floating surfaces (menus, dialogs, listboxes, tooltips) inherit `surface0`
// rather than `popover`, so zeroing that token took them with it. Fixed with
// a stylesheet rather than a bundle patch: Paseo emits its theme as CSS
// custom properties, so OVERLAY_FILL follows the theme picker for every built-in
// theme for free. Selectors are ARIA roles/Paseo's own test ids, both far
// more stable across releases than a minified style object.
const FLOATING_SURFACES = [
  '[aria-modal="true"]',
  '[role="dialog"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="tooltip"]',
  '[data-menu-surface="true"]',
];
/** The composer's "/" and "@" list. */
const AUTOCOMPLETE_LIST = '[data-testid="composer-autocomplete-popover"] > *';

export const FLOATING_SURFACES_CSS = `
    <style id="paseo-vibrancy-floating-surfaces">
      /* added by paseo-vibrancy: floating surfaces are glass, blurred so
         what is behind them stays unreadable */
      :root {
        --paseo-glass-fill: var(--colors-interaction-highlight, rgba(255, 255, 255, 0.08));
        --paseo-frost-fill: color-mix(in srgb, ${FROST_TONE}, transparent);
        --paseo-frost-blur: blur(14px) saturate(1.2);
        /* the same for cards with no blur, which never need the tint mixed in */
        --paseo-card-fill: color-mix(in srgb, ${FROST_TONE}, transparent);
        --paseo-overlay-fill: color-mix(in srgb, var(--colors-surface2, #262626) 60%, transparent);
        --paseo-floating-blur: ${SOLID_BLUR};
      }
      @property ${POPUP_MARK} {
        syntax: "<integer>";
        inherits: false;
        initial-value: 0;
      }
      /* the page is cut away under this popup, so the window's glass is all
         that is behind it: no blur, and a fill light enough to see it */
      [${CUT_ATTRIBUTE}="popup"] {
        --paseo-overlay-fill: color-mix(in srgb, var(--colors-surface2, #262626) 40%, transparent);
        --paseo-floating-blur: none;
      }
      [${CUT_ATTRIBUTE}="inner"] {
        --paseo-overlay-fill: transparent;
        --paseo-floating-blur: none;
      }
      ${AUTOCOMPLETE_LIST} {
        ${POPUP_MARK}: 1;
      }
      ${POPUP_SEEN_KEYFRAMES}
      ${popupSeenRule([AUTOCOMPLETE_LIST]).replaceAll("\n", "\n      ")}
      ${FLOATING_SURFACES.join(",\n      ")} {
        ${POPUP_MARK}: 1;
        background-color: ${OVERLAY_FILL} !important;
        backdrop-filter: ${FLOATING_BLUR} !important;
        border-color: transparent !important;
      }
      /* a picker's search row is filled with surface1, a dark bar on glass */
      [data-testid="combobox-desktop-container"] div:has(> div > input) {
        background-color: transparent !important;
      }
      /* the diff's sticky file header: a header-sized canvas, painted with
         the now-transparent header surface over scrolling code. Its wrapper
         spans the whole file section, so only the canvas gets the glass. */
      [data-diff-sticky-header-path] canvas {
        background-color: ${OVERLAY_FILL};
        backdrop-filter: ${GLASS_BLUR};
      }
      /* Paseo's shell gives every [tabindex] element -webkit-app-region:
         no-drag, and in the desktop window that region is where
         backdrop-filter stopped rendering: the combobox popup (tabindex -1,
         portaled to #overlay-root) showed its backdrop unblurred while
         popups without a tabindex blurred. Dropdown menus (MenuSurface,
         marked data-menu-surface, also tabindex -1) get the same reset.
         Popups sit over content, so they need no region of their own; their
         items and buttons keep their own no-drag. */
      #overlay-root :is([aria-modal="true"], [role="dialog"], [role="menu"], [role="listbox"], [role="tooltip"]),
      [data-menu-surface="true"] {
        -webkit-app-region: initial !important;
      }
      /* xterm sits flush against the pane edge; FitAddon subtracts this */
      .xterm {
        padding: __PADDING__;
      }
      /* the workspace title is Light (300) from 720px up, which reads
         hairline-thin against native text; Medium sits just above the
         Regular (400) text around it */
      [data-testid="workspace-header-title"] {
        font-weight: 500 !important;
      }
      /* the line between the sidebar's top area and its workspace list; the
         list has none above the footer either */
      [data-testid="sidebar-nav-separator"] {
        border-color: transparent !important;
      }
      /* Paseo fades the sidebar list by painting the sidebar colour, which is
         clear here, so these fade by a mask instead. A list too short to
         scroll has no active scroll timeline, so the 0px initial values leave
         it unfaded. */
      @property --paseo-scroll-fade-start {
        syntax: "<length>";
        inherits: false;
        initial-value: 0px;
      }
      @property --paseo-scroll-fade-end {
        syntax: "<length>";
        inherits: false;
        initial-value: 0px;
      }
      @property --paseo-scroll-clear {
        syntax: "<length>";
        inherits: false;
        initial-value: 0px;
      }
      @keyframes paseo-scroll-fade-start {
        to { --paseo-scroll-fade-start: ${SCROLL_FADE}; }
      }
      @keyframes paseo-scroll-fade-end {
        from { --paseo-scroll-fade-end: ${SCROLL_FADE}; }
      }
      ${FADED_SCROLLERS} {
        mask-image: linear-gradient(to bottom, transparent, #000 var(--paseo-scroll-fade-start), #000 calc(100% - var(--paseo-scroll-clear) - var(--paseo-scroll-fade-end)), transparent calc(100% - var(--paseo-scroll-clear)));
        animation: paseo-scroll-fade-start linear both, paseo-scroll-fade-end linear both;
        animation-timeline: scroll(self);
        animation-range: 0 ${SCROLL_FADE}, calc(100% - ${SCROLL_FADE}) 100%;
      }
      /* Tabs too many for their row fade by the same mask, sideways: Paseo's own
         shades are surface0, which shows as opaque surface1 on glass. */
      [data-testid^="workspace-tabs-scroll-shade-"] {
        display: none;
      }
      ${SCROLLING_TABS} {
        mask-image: linear-gradient(to right, transparent, #000 var(--paseo-scroll-fade-start), #000 calc(100% - var(--paseo-scroll-fade-end)), transparent);
        animation: paseo-scroll-fade-start linear both, paseo-scroll-fade-end linear both;
        animation-timeline: scroll(self inline);
        animation-range: 0 ${SCROLL_FADE}, calc(100% - ${SCROLL_FADE}) 100%;
      }
      /* The chat's mask hides the window tint from the backdrop-filter of the
         message bubbles and expanded tool calls inside it, which left them
         clearer. So their frosted fill carries the tint itself. A hole cut
         under a popup hides it in the same way; only the frosted parts are
         named, as a variable on the page would restyle all of it. With no blur
         there is nothing to make up for, and the extra tint only darkens them. */
      :root:not([${FROST_BLUR_ATTRIBUTE}="off"]) [data-testid="agent-chat-scroll"],
      :root:not([${FROST_BLUR_ATTRIBUTE}="off"]) [${CUT_ATTRIBUTE}="page"] :is([data-testid="message-input-root"], [data-testid="scroll-to-bottom-button"], [data-testid^="composer-"][data-testid$="-pill"]) {
        --paseo-frost-fill: color-mix(in srgb, ${FROST_TONE}, var(--paseo-wash-base) calc(var(--paseo-tint, 0.85) * 65%));
      }
      /* With no blur, chat text would show through what floats over it. So the
         scroll-to-bottom button is solid, and the chat ends above the pills,
         which keep the message box's fill. */
      :root[${FROST_BLUR_ATTRIBUTE}="off"] body {
        --paseo-frost-blur: none;
        --paseo-frost-float-fill: color-mix(in srgb, ${FROST_TONE}, var(--paseo-wash-base));
      }
      :root[${FROST_BLUR_ATTRIBUTE}="off"] [${UNDER_PILLS_ATTRIBUTE}] {
        --paseo-scroll-clear: ${PILL_BAR_HEIGHT};
      }
      :root[${FROST_BLUR_ATTRIBUTE}="off"] [data-testid="agent-chat-scroll"] {
        --paseo-floating-blur: none;
        --paseo-overlay-fill: color-mix(in srgb, var(--colors-surface2, #262626) 60%, var(--paseo-wash-base));
      }
      /* Paseo cuts a long message at 240px and covers what is under "Show more"
         with the bubble's stock colour, which shows as a strip on glass. The
         message fades out above the button instead. Only the cut message has a
         gradient beside the button. */
      ${MESSAGE_CUT}:has(> :nth-child(2)) {
        background-color: transparent;
      }
      ${MESSAGE_CUT} > :nth-last-child(2) {
        display: none;
      }
      :has(+ ${MESSAGE_CUT} > :nth-child(2)) {
        /* the button takes the last 18px, of a message only just too long too */
        --paseo-cut: min(240px, 100% - 18px);
        mask-image: linear-gradient(to bottom, #000 calc(var(--paseo-cut) - 48px), transparent var(--paseo-cut));
      }
      /* better-paseo's copy button on a long table: stick below the fade */
      [data-testid="agent-chat-scroll"] [data-testid="table-sticky-corner"] {
        top: ${SCROLL_FADE} !important;
      }${ROW_TITLE_CSS}${TOP_BAR_CSS}${SIDEBAR_EDGE_CSS}
    </style>
`;

export const PLUGIN_LOOKS_CSS = pluginLooksCss({ fill: OVERLAY_FILL, blur: FLOATING_BLUR });

// The filter FLOATING_BLUR ends on; it must live in the same document as the
// surfaces, ahead of React's root. `flood-color` is set through `style` so
// the theme var resolves (a presentation attribute would not take `var()`).
export const SOLID_BACKDROP_SVG = `
    <svg aria-hidden="true" width="0" height="0" style="position: absolute">
      <filter id="${SOLID_BACKDROP_ID}" color-interpolation-filters="sRGB">
        <feFlood style="flood-color: var(--paseo-wash-base)" result="base" />
        <feComposite in="SourceGraphic" in2="base" operator="over" />
      </filter>
    </svg>
`;

export const POPUP_CUT_SCRIPT = popupCutScript([
  ...FLOATING_SURFACES,
  ...Object.values(FLOATING_GROUPS).flatMap(({ selectors, custom = [] }) => [...selectors, ...custom.map(({ selector }) => selector)]),
]);

// Every table/constant above, aggregated for the build fingerprint: a
// patch rewrite (anchor, replacement, or constant) should change the
// fingerprint the same way a Ghostty-derived term value does.
export const BUILD_TABLES = {
  TOP_ROW_DROPS,
  COMPOSER_GAP,
  CLEAR_LINES,
  RENDERER_PATCHES,
  NAVIGATOR_BACKDROP,
  PANE,
  SURFACE1_VAR,
  INK_SURFACE0,
  HOVER_HIGHLIGHT,
  BACKDROP_MASKS,
  SCRIM_COLOURS,
  KEBAB_CHIP_TOKEN,
  KEBAB_CHIP,
  ROW_SHORTCUT,
  LABELS_LINE,
  ARCHIVE_HIDES_STAT,
  TAB_FILLS,
  TAB_GLASS,
  FILE_TAB_REUSE,
  NATIVE_UPDATES,
  UPDATE_BRIDGE_PREFIX,
  WINDOW_CHROME_PAYLOAD,
  ALPHA_HELPER,
  PLUGIN_BUNDLE_HOOK,
  PLUGIN_PATCHES,
  PLUGIN_SOURCE_PREFIX,
  SURFACE_PATCHES,
  TERMINAL_DAEMON_BACKGROUND,
  OVERLAY_PANEL_FILL,
  SELECTION_FILLS,
  OXOCARBON_ANSI,
  STOCK_ANSI,
  DIFF_SCROLL_CLEAR,
  DIFF_HEADER_CARD,
  DIFF_HEADER_PUSH,
  DIFF_LINE_BLOCKS,
  DIFF_CODE_BOX,
  GLASS_SURFACES,
  TERMINAL_METRICS,
  TERMINAL_METRICS_SYNC,
  HTML_FLASH_GUARD,
  HTML_WASH_REPLACEMENT,
  FLOATING_SURFACES_CSS,
  PLUGIN_LOOKS_CSS,
  SOLID_BACKDROP_SVG,
  POPUP_CUT_SCRIPT,
} as const;
