import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { patchIndexHtml, patchRenderer, patchRendererChunks, rendererFiles } from "../server/patch-renderer.ts";
import { PatchCountError } from "../server/patch-engine.ts";
import { FLOATING_GROUPS } from "../server/plugin-looks-css.ts";
import { BUILD_TABLES, FLOATING_SURFACES_CSS, PANE, PLUGIN_LOOKS_CSS, POPUP_CUT_SCRIPT, SCRIM_COLOURS } from "../server/renderer-patches.ts";
import type { TermMetrics } from "../server/ghostty.ts";
import { resourcesDir } from "../server/layout.ts";

const DEFAULT_TERM: TermMetrics = {
  fontSize: 13.5,
  lineHeight: 1.1,
  padding: "0 0 0 10px",
  cursorStyle: "bar",
  fontFamily: null,
  fontWeight: 400,
  fontWeightBold: 600,
  ansi: "oxocarbon",
};

const STOCK_ANSI_TEXT = '{red:"#e07070",green:"#5dba80",yellow:"#e0c070",brightWhite:"#ffffff"}';

test("patchRenderer replaces the stock ANSI palette when ansi is oxocarbon", () => {
  const { src, notes } = patchRenderer(STOCK_ANSI_TEXT, DEFAULT_TERM);
  assert.ok(!src.includes('red:"#e07070"'));
  assert.ok(notes.some((n) => n.startsWith("ok      oxocarbon ANSI")));
});

test("patchRenderer leaves the stock ANSI palette alone, with no MISSED note for it, when ansi is paseo", () => {
  const { src, notes } = patchRenderer(STOCK_ANSI_TEXT, { ...DEFAULT_TERM, ansi: "paseo" });
  assert.ok(src.includes(STOCK_ANSI_TEXT));
  assert.ok(!notes.some((n) => n.includes("oxocarbon ANSI")));
});

test("patchRenderer clears the react-navigation backdrop to the live pane var", () => {
  const { src, notes } = patchRenderer("x background:'rgb(242, 242, 242)' y", DEFAULT_TERM);
  assert.ok(src.includes('background:"var(--paseo-pane-bg, transparent)"'));
  assert.ok(notes.some((n) => n.startsWith("ok      react-navigation backdrop")));
});

test("patchRenderer throws PatchCountError when a target appears the wrong number of times", () => {
  const src = "allowTransparency:!1 allowTransparency:!1";
  assert.throws(() => patchRenderer(src, DEFAULT_TERM), PatchCountError);
});

test("patchRenderer applies xterm allowTransparency and records a MISSED note for absent anchors", () => {
  const { src, notes } = patchRenderer("allowTransparency:!1", DEFAULT_TERM);
  assert.ok(src.includes("allowTransparency:!0"));
  assert.ok(notes.some((n) => n.startsWith("MISSED")));
});

const TERMINAL_CTOR =
  'cursorStyle:"bar",fontFamily:(0,r(d[7]).resolveTerminalFontFamily)(s.fontFamily),fontSize:(0,r(d[7]).resolveTerminalFontSize)(s.fontSize),linkHandler:{activate:o},lineHeight:1,';
const TERMINAL_SYNC =
  "s.options.fontFamily=(0,r(d[7]).resolveTerminalFontFamily)(t.fontFamily),s.options.fontSize=(0,r(d[7]).resolveTerminalFontSize)(t.fontSize)";

test("patchRenderer substitutes an explicit font family and size into terminal metrics (both sites)", () => {
  const src = TERMINAL_CTOR + TERMINAL_SYNC;
  const term: TermMetrics = { ...DEFAULT_TERM, fontFamily: "Maple Mono NF", fontSize: 14 };
  const { src: patched, notes } = patchRenderer(src, term);
  assert.ok(patched.includes('fontFamily:"Maple Mono NF"'));
  assert.ok(patched.includes("fontSize:14"));
  assert.ok(patched.includes("fontWeight:400,fontWeightBold:600,"));
  assert.ok(patched.includes("linkHandler:{activate:o},lineHeight:1.1,"));
  assert.ok(patched.includes('s.options.fontFamily="Maple Mono NF"'));
  assert.ok(patched.includes("s.options.fontSize=14"));
  assert.ok(notes.some((n) => n.startsWith("ok      terminal metrics (")));
  assert.ok(notes.some((n) => n.startsWith("ok      terminal metrics (settings sync)")));
});

test("patchRenderer skips the settings-sync site when fontFamily and fontSize are both null", () => {
  const src = TERMINAL_CTOR;
  const term: TermMetrics = { ...DEFAULT_TERM, fontFamily: null, fontSize: null };
  const { notes } = patchRenderer(src, term);
  assert.ok(!notes.some((n) => n.includes("settings sync")));
});

function fakeRenderer(files: Record<string, string>): string {
  const app = mkdtempSync(join(tmpdir(), "vibrancy-renderer-path-"));
  const webDist = join(resourcesDir(app), "app-dist");
  const jsDir = join(webDist, "_expo", "static", "js", "web");
  mkdirSync(jsDir, { recursive: true });
  writeFileSync(join(webDist, "index.html"), '<script src="/_expo/static/js/web/index-abc123.js"></script>');
  for (const [name, text] of Object.entries(files)) writeFileSync(join(jsDir, name), text);
  return app;
}

test("rendererFiles puts the bundle index.html references first, then every other chunk", () => {
  const app = fakeRenderer({ "index-abc123.js": "", "terminal-pane-f00.js": "", "__common-0a1.js": "", "index-abc123.js.br": "" });
  try {
    const jsDir = join(resourcesDir(app), "app-dist", "_expo", "static", "js", "web");
    assert.deepEqual(rendererFiles(app), ["index-abc123.js", "__common-0a1.js", "terminal-pane-f00.js"].map((name) => join(jsDir, name)));
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
});

test("rendererFiles throws when index.html references a bundle missing on disk", () => {
  const app = fakeRenderer({ "terminal-pane-f00.js": "" });
  try {
    assert.throws(() => rendererFiles(app), /missing on disk/);
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
});

test("patchRendererChunks patches code in any chunk and keeps the helpers in the entry bundle", () => {
  const { sources, notes } = patchRendererChunks(["var entry=1;", `var chunk=${TERMINAL_CTOR}allowTransparency:!1;`], DEFAULT_TERM);
  assert.equal(sources.length, 2);
  assert.ok(sources[0]!.startsWith("var __paseoAlpha=") && sources[0]!.endsWith("var entry=1;"));
  assert.ok(sources[1]!.startsWith("var chunk=") && !sources[1]!.includes("__paseoAlpha"));
  assert.ok(sources[1]!.includes("allowTransparency:!0") && sources[1]!.includes("lineHeight:1.1,"));
  assert.ok(notes.includes("ok      terminal metrics (1x)"));
});

test("patchIndexHtml turns the dark-only flash guard into a wash for both modes and injects the floating-surfaces style", () => {
  const html =
    "<head><style>\n      @media (prefers-color-scheme: dark) {\n        html,\n        body {\n          background-color: #181b1a;\n        }\n      }\n" +
    '</style></head><body><div id="root"></div></body>';
  const { html: patched, notes } = patchIndexHtml(html, "0 0 0 10px");
  const style = patched.slice(patched.indexOf("<style>") + 7, patched.indexOf("</style>"));
  const [unconditional, dark] = style.split("@media (prefers-color-scheme: dark)");
  assert.match(unconditional!, /body \{ --paseo-wash-base: var\(--colors-surface1, #ffffff\); background-color: color-mix\(in srgb, var\(--paseo-wash-base\) calc\(var\(--paseo-tint, 0\.85\) \* 100%\), transparent\); \}/);
  assert.match(dark!, /\{ body \{ --paseo-wash-base: var\(--colors-surface1, #181b1a\); \} \}/);
  assert.ok(!dark!.includes("background-color"));
  assert.ok(patched.indexOf('<style id="paseo-vibrancy-floating-surfaces">') < patched.indexOf("</head>"));
  assert.ok(patched.includes("padding: 0 0 0 10px;"));
  assert.deepEqual(notes, [
    "ok      window wash (1x)",
    "ok      glass floating surfaces (1x)",
    "ok      plugin looks (1x)",
    "ok      solid floating backdrop (1x)",
    "ok      glass under popups (1x)",
  ]);
  assert.ok(patched.indexOf('<script id="paseo-vibrancy-popup-cut">') > patched.indexOf('<div id="root">'));
  assert.ok(patched.indexOf('<style id="paseo-vibrancy-plugin-looks">') > patched.indexOf('<style id="paseo-vibrancy-floating-surfaces">'));
});

test("the blur every floating surface uses ends on the solid backdrop, until a popup is cut", () => {
  const blur = (selector: string) => floatingSurfaceRules().find(([name]) => name === selector)![1];
  assert.match(blur(":root"), /--paseo-floating-blur:[^;]*url\(#paseo-vibrancy-solid-backdrop\);/);
  assert.match(blur('[data-pv-cut="popup"]'), /--paseo-floating-blur: none;/);
});

test("every filter the floating surfaces reference is defined in the patched document's body", () => {
  const { html: patched } = patchIndexHtml('<head></head><body class="x"><div id="root"></div></body>', "0");
  const referenced = [...patched.matchAll(/url\(#([\w-]+)\)/g)].map((m) => m[1]);
  assert.ok(referenced.length > 0);
  const body = patched.slice(patched.indexOf('<body class="x">'), patched.indexOf('<div id="root">'));
  for (const id of new Set(referenced)) assert.ok(body.includes(`<filter id="${id}"`), `filter #${id} is defined before React's root`);
});

test("patchIndexHtml reports a MISSED note when the flash guard is absent, without skipping the style injection", () => {
  const { notes } = patchIndexHtml("<head></head>", "0 0 0 10px");
  assert.ok(notes[0]!.startsWith("MISSED  window wash"));
  assert.ok(notes[1]!.startsWith("ok      glass floating surfaces"));
  assert.ok(notes[2]!.startsWith("ok      plugin looks"));
  assert.ok(notes[3]!.startsWith("MISSED  solid floating backdrop"));
  assert.ok(notes[4]!.startsWith("MISSED  glass under popups"));
});

function fileTabReuseFn(o: string): string {
  return (
    `function c(${o}){return"working_diff"===${o}.nextTarget.kind?"working_diff"===${o}.currentTarget.kind:` +
    `"file"===${o}.nextTarget.kind&&"file"===${o}.currentTarget.kind&&` +
    `!(0,n.getPanelInstanceAttributes)({serverId:${o}.serverId,workspaceId:${o}.workspaceId,tabId:${o}.tabId}).modified}`
  );
}

function canReplace(fnText: string, target: { nextTarget: string; currentTarget: string }): boolean {
  const build = new Function(
    "n",
    `${fnText};return c;`,
  ) as (n: { getPanelInstanceAttributes: () => { modified: boolean } }) => (o: unknown) => boolean;
  const fn = build({ getPanelInstanceAttributes: () => ({ modified: false }) });
  return fn({
    nextTarget: { kind: target.nextTarget },
    currentTarget: { kind: target.currentTarget },
    serverId: "s",
    workspaceId: "w",
    tabId: "t",
  });
}

test("patchRenderer's file tab reuse guard follows the global flag at call time", () => {
  const flags = globalThis as Record<string, unknown>;
  const { src, notes } = patchRenderer(fileTabReuseFn("q"), DEFAULT_TERM);
  assert.ok(notes.includes("ok      file tab reuse guard (1x)"));
  const fileToFile = { nextTarget: "file", currentTarget: "file" };
  const diffToDiff = { nextTarget: "working_diff", currentTarget: "working_diff" };
  try {
    delete flags.__paseoOpenFilesInNewTab;
    assert.equal(canReplace(src, fileToFile), true);
    assert.equal(canReplace(src, diffToDiff), true);
    flags.__paseoOpenFilesInNewTab = true;
    assert.equal(canReplace(src, fileToFile), false);
    assert.equal(canReplace(src, diffToDiff), true);
  } finally {
    delete flags.__paseoOpenFilesInNewTab;
  }
});

test("patchRenderer records a MISSED note for the file tab reuse guard when its anchor is absent", () => {
  const { notes } = patchRenderer("var x=1;", DEFAULT_TERM);
  assert.ok(notes.some((n) => n.startsWith("MISSED") && n.includes("file tab reuse guard")));
});

const SPREAD_SURFACES =
  'toast:{alignSelf:"center",maxWidth:"100%",gap:e.spacing[2],backgroundColor:e.colors.surface0,borderRadius:e.borderRadius["2xl"],...e.shadow.md},' +
  'inputWrapper:{flexShrink:1,flexDirection:"column",gap:e.spacing[3],backgroundColor:e.colors.surface1,borderWidth:e.borderWidth[1],borderColor:e.colors.borderAccent},' +
  'scrollToBottomButton:{width:48,height:48,borderRadius:24,backgroundColor:e.colors.surface2,alignItems:"center",...e.shadow.sm},' +
  'container:{flexShrink:1,minHeight:46,backgroundColor:t.colors.surface1,borderWidth:t.borderWidth[1],borderColor:t.colors.borderAccent,borderRadius:t.borderRadius.lg,overflow:"hidden",...t.shadow.md}';

test("patchRenderer glasses the floating surfaces, including the autocomplete list", () => {
  const { src, notes } = patchRenderer(SPREAD_SURFACES, DEFAULT_TERM);
  for (const label of ["glass toast pill", "glass composer", "glass scroll-to-bottom button", "glass autocomplete list"]) {
    assert.ok(notes.includes(`ok      ${label} (1x)`), label);
  }
  const list = src.slice(src.indexOf("minHeight:46"));
  assert.ok(!list.includes("t.colors.surface1"), "the autocomplete list loses its opaque fill");
  assert.match(list, /^minHeight:46,backgroundColor:"var\(--paseo-overlay-fill\)",backdropFilter:"var\(--paseo-floating-blur\)",borderWidth:0,borderColor:/);
});

const RESOLVER =
  'function({workspace:t,trailing:o,hasArchiveAction:n,isHovered:s,isTouchPlatform:c,showShortcut:l}){const u=(0,w.hasSidebarWorkspaceTrailing)({workspace:t,trailing:o}),p=Boolean(n&&(s||c))&&!l,h=u&&!(n&&c);let S="absent";h&&(S=l?"hidden":"visible");return{trailingPresentation:S,showKebab:p,showArchiveButton:p&&s&&!c,showScrim:p&&s,renderSlot:n||u,reserveSlotWidth:h||n&&c}}';

type Resolver = (input: { isHovered: boolean; isTouchPlatform: boolean; showShortcut: boolean }) => {
  trailingPresentation: string;
  showArchiveButton: boolean;
};

function patchedResolver(src: string): Resolver {
  const fn = src.slice(src.indexOf("function({workspace"));
  const resolve = new Function("w", `return ${fn}`)({ hasSidebarWorkspaceTrailing: () => true });
  return (input) => resolve({ workspace: {}, trailing: {}, hasArchiveAction: true, ...input });
}

test("patchRenderer hides a sidebar row's diff stat while the archive button covers it", () => {
  const { src, notes } = patchRenderer(RESOLVER, DEFAULT_TERM);
  assert.ok(notes.includes("ok      archive button hides diff stat (1x)"));
  const resolve = patchedResolver(src);
  const hovered = resolve({ isHovered: true, isTouchPlatform: false, showShortcut: false });
  assert.equal(hovered.showArchiveButton, true);
  assert.equal(hovered.trailingPresentation, "hidden");
  assert.equal(resolve({ isHovered: false, isTouchPlatform: false, showShortcut: false }).trailingPresentation, "visible");
  assert.equal(resolve({ isHovered: false, isTouchPlatform: false, showShortcut: true }).trailingPresentation, "hidden");
});

const DIFF_SCROLL_BLIT =
  'function I(t){const n=t.nextTop-t.currentTop;if(!t.canReuse||0===n||Math.abs(n)>=t.canvasHeight)return{paintTop:0,paintHeight:t.canvasHeight};const o=Math.round(Math.abs(n)*t.ratio),l=t.pixelHeight-o;t.scratch.width!==t.pixelWidth&&(t.scratch.width=t.pixelWidth),t.scratch.height!==t.pixelHeight&&(t.scratch.height=t.pixelHeight);const s=t.scratch.getContext("2d");return s?(s.setTransform(1,0,0,1,0,0),s.globalCompositeOperation="copy",s.drawImage(t.canvas,0,0),t.context.setTransform(1,0,0,1,0,0),n>0?(t.context.drawImage(t.scratch,0,o,t.pixelWidth,l,0,0,t.pixelWidth,l),{paintTop:t.canvasHeight-Math.abs(n),paintHeight:Math.abs(n)}):(t.context.drawImage(t.scratch,0,0,t.pixelWidth,l,0,o,t.pixelWidth,l),{paintTop:0,paintHeight:Math.abs(n)})):{paintTop:0,paintHeight:t.canvasHeight}}';

function scrollDiffCanvas(src: string, nextTop: number): string[] {
  const blit = new Function(`return ${src.slice(src.indexOf("function I("))}`)();
  const calls: string[] = [];
  const context = {
    setTransform: () => {},
    clearRect: (...a: number[]) => calls.push(`clearRect ${a.join(",")}`),
    drawImage: () => calls.push("drawImage"),
  };
  const scratchContext = { setTransform: () => {}, drawImage: () => {} };
  const scratch = { width: 0, height: 0, getContext: () => scratchContext };
  blit({
    canvas: {},
    context,
    scratch,
    canReuse: true,
    currentTop: 500,
    nextTop,
    canvasHeight: 300,
    pixelWidth: 200,
    pixelHeight: 600,
    ratio: 2,
  });
  return calls;
}

test("patchRenderer clears the diff canvas before drawing its scrolled rows back, so transparent rows don't stack", () => {
  const { src, notes } = patchRenderer(DIFF_SCROLL_BLIT, DEFAULT_TERM);
  assert.ok(notes.includes("ok      clear diff canvas before scroll (1x)"));
  for (const nextTop of [540, 460]) {
    assert.deepEqual(scrollDiffCanvas(src, nextTop), ["clearRect 0,0,200,600", "drawImage"], `nextTop ${nextTop}`);
  }
});

const DIFF_HEADER_PAINT =
  'function o(t){const{context:o,file:c,palette:f,viewportWidth:u,y:p}=t;o.fillStyle=t.activePath===c.path?f.headerActiveSurface:f.headerSurface,o.fillRect(0,p,u,r(d[1]).DIFF_FILE_HEADER_HEIGHT),o.fillStyle=f.headerBorder,o.fillRect(0,p+r(d[1]).DIFF_FILE_HEADER_HEIGHT-1,u,1);const x=u-r(d[1]).DIFF_FILE_HEADER_RIGHT;o.fillText(c.path,x,p)}';

test("patchRenderer leaves only the text of a diff's file header to the canvas in card style", () => {
  const { src, notes } = patchRenderer(DIFF_HEADER_PAINT, DEFAULT_TERM);
  assert.ok(notes.includes("ok      diff file header card (1x)"));
  const paint = (style: string) => {
    const calls: string[] = [];
    const context = {
      fillStyle: "",
      fillRect: (...box: number[]) => calls.push(`${context.fillStyle} ${box}`),
      fillText: (text: string) => calls.push(text),
    };
    const page = { documentElement: { getAttribute: (name: string) => (name === "data-pv-top-bar" ? style : null) } };
    new Function("r", "d", "document", "input", `${src};o(input)`)(
      () => ({ DIFF_FILE_HEADER_HEIGHT: 30, DIFF_FILE_HEADER_RIGHT: 12 }),
      [],
      page,
      { context, file: { path: "a.ts" }, activePath: "a.ts", viewportWidth: 200, y: 40, palette: { headerActiveSurface: "hover", headerSurface: "plain", headerBorder: "line" } },
    );
    return calls;
  };
  assert.deepEqual(paint("card"), ["a.ts"]);
  assert.deepEqual(paint("fade"), ["hover 0,40,200,30", "line 0,69,200,1", "a.ts"]);
});

// headerSectionHeight in Paseo 0.23.3: how far a file's header stays at the top
const DIFF_HEADER_BOX = "function s(t,n){return Math.min(n,t.bottom+t.headerHeight)-t.top}";

test("patchRenderer has a diff's next file header push the last one out in card style, so glass headers never overlap", () => {
  const { src, notes } = patchRenderer(DIFF_HEADER_BOX, DEFAULT_TERM);
  assert.ok(notes.includes("ok      diff file header makes way (1x)"));
  const height = (style: string, bottom: number) => {
    const page = { documentElement: { getAttribute: (name: string) => (name === "data-pv-top-bar" ? style : null) } };
    return new Function("document", "file", "documentHeight", `${src};return s(file,documentHeight)`)(page, { top: 100, bottom, headerHeight: 30 }, 500);
  };
  assert.equal(height("card", 300), 200);
  assert.equal(height("fade", 300), 230);
  // the last file ends with the diff in both
  assert.equal(height("card", 500), 400);
  assert.equal(height("fade", 500), 400);
});

const DIFF_ROW_PAINT =
  'function x(t,o){return t?.type??"empty"}function f(o){const l=o.viewportWidth/o.row.cells.length;o.row.cells.forEach((c,s)=>{const f=s*l;if(o.context.fillStyle=x(c,o.palette),o.context.fillRect(f,o.y,l,o.row.height),o.row.reviewHeight>0)return})}';

/** What the canvas fills for `types`, 20px rows of one or two columns: `[top, bottom, top corners, bottom corners]` per rounded box, "box" for a square one. */
function paintDiffRows(style: string, types: readonly (readonly (string | null)[])[], change: (rows: Record<string, unknown>[]) => void = () => {}) {
  const { src, notes } = patchRenderer(DIFF_ROW_PAINT, DEFAULT_TERM);
  assert.ok(notes.includes("ok      diff line blocks (1x)"));
  const rows = types.map((cells, index): Record<string, unknown> => ({ kind: "line", index, fileIndex: 0, height: 20, reviewHeight: 0, cells: cells.map((type) => type && { type }) }));
  change(rows);
  const fills: unknown[] = [];
  const context = {
    fillRect: () => fills.push("box"),
    beginPath() {},
    roundRect: (_x: number, y: number, _w: number, h: number, [top, , bottom]: number[]) => fills.push([y, y + h, top, bottom]),
    fill() {},
  };
  const page = { documentElement: { getAttribute: () => style } };
  const paint = new Function("document", `${src};return f`)(page) as (input: unknown) => void;
  for (const row of rows) paint({ context, model: { rows }, row, y: (row.index as number) * 20, viewportWidth: 200, palette: {} });
  return fills;
}

test("the diff draws each run of added or removed lines as one rounded block in card style", () => {
  const types = [["context"], ["remove"], ["remove"], ["remove"], ["add"], ["context"]];
  assert.deepEqual(paintDiffRows("card", types), ["box", [21, 40, 6, 0], [40, 60, 0, 0], [60, 79, 0, 6], [81, 99, 6, 6], "box"]);
  assert.deepEqual(paintDiffRows("fade", types), Array(6).fill("box"));
});

test("a diff block ends at the edge of its file, at a review comment, and in each column on its own", () => {
  const added = [["add"], ["add"]];
  const apart = [[1, 19, 6, 6], [21, 39, 6, 6]];
  assert.deepEqual(paintDiffRows("card", added, (rows) => void (rows[1]!.fileIndex = 1)), apart);
  assert.deepEqual(paintDiffRows("card", added, (rows) => void Object.assign(rows[0]!, { height: 50, reviewHeight: 30 })), apart);
  assert.deepEqual(paintDiffRows("card", [["remove", "add"], ["remove", null]]), [[1, 20, 6, 0], [1, 19, 6, 6], [20, 39, 0, 6], "box"]);
});

const FACTORIES =
  'function k(t){const p=(0,n.derivePageSurfaceStates)({surface:t.surface0,foreground:t.foreground,scheme:"light"}),c=(0,n.deriveSurfaceStates)(t.surfaceSidebar,t.foreground,"light"),o=(0,n.deriveBorderLadder)({surface0:t.surface0,surface1:t.surface1,foreground:t.foreground,scheme:"light"});return{surface0:t.surface0,surface1:t.surface1,border:o.border,surfaceHover:t.surfaceHover??p.hover,surfaceSelected:t.surfaceSelected??p.selected,surfaceSidebar:t.surfaceSidebar,surfaceSidebarHover:t.surfaceSidebarHover??c.hover,surfaceSidebarSelected:t.surfaceSidebarSelected??c.selected,surfaceWorkspace:t.surface0,surfaceSegmentThumb:t.surface0,interactionHighlight:"rgba(0, 0, 0, 0.06)"}}' +
  'function O(t){const c=t.foreground??"#fafafa",p=(0,n.derivePageSurfaceStates)({surface:t.surface0,foreground:c,scheme:"dark"}),f=(0,n.deriveSurfaceStates)(t.surfaceSidebar,c,"dark"),l=(0,n.deriveBorderLadder)({surface0:t.surface0,surface1:t.surface1,foreground:c,scheme:"dark"});return{surface0:t.surface0,surface1:t.surface1,border:l.border,surfaceHover:t.surfaceHover??p.hover,surfaceSelected:t.surfaceSelected??p.selected,surfaceSidebar:t.surfaceSidebar,surfaceSidebarHover:t.surfaceSidebarHover??f.hover,surfaceSidebarSelected:t.surfaceSidebarSelected??f.selected,surfaceWorkspace:t.surface1,surfaceSegmentThumb:t.surface3,interactionHighlight:"rgba(255, 255, 255, 0.08)"}}';

type Factory = (palette: Record<string, string>) => Record<
  "surface0" | "border" | "surfaceHover" | "surfaceSelected" | "surfaceSidebarSelected" | "surfaceWorkspace",
  string
>;

function patchedFactories(factories: string): { light: Factory; dark: Factory } {
  const { src, notes } = patchRenderer(factories, DEFAULT_TERM);
  assert.ok(notes.includes("ok      app surface fill (2x)"));
  assert.ok(notes.includes("ok      glass selection (dark) (1x)"));
  assert.ok(notes.includes("ok      glass selection (light) (1x)"));
  const derive = {
    deriveSurfaceStates: () => ({ hover: "#202020", selected: "#29292a" }),
    derivePageSurfaceStates: () => ({ hover: "#2a2a2a", selected: "#333333" }),
    deriveBorderLadder: ({ surface0 }: { surface0: string }) => ({ border: `ladder from ${surface0}` }),
  };
  const [light, dark] = new Function("n", `${src};return [k,O];`)(derive) as [Factory, Factory];
  return { light, dark };
}

const SELECTION_PALETTE = {
  surface0: "#181b1a",
  surface1: "#1e2120",
  surface2: "#262626",
  surface3: "#414243",
  surface4: "#565758",
  surfaceSidebar: "#161616",
};

test("patchRenderer clears the app surface but derives the borders from its opaque colour", () => {
  const { light, dark } = patchedFactories(FACTORIES);
  for (const factory of [light, dark]) {
    assert.equal(factory(SELECTION_PALETTE).surface0, "rgba(24, 27, 26, 0)");
    assert.equal(factory(SELECTION_PALETTE).border, "ladder from #181b1a");
  }
});

test("patchRenderer glasses the derived selection, stepping dark themes up to surface3", () => {
  const { light, dark } = patchedFactories(FACTORIES);
  const pluginTheme = { ...SELECTION_PALETTE, surfaceSidebarSelected: "#123456" };
  assert.equal(dark(SELECTION_PALETTE).surfaceSidebarSelected, "rgba(65, 66, 67, 0.8)");
  assert.equal(dark(pluginTheme).surfaceSidebarSelected, "rgba(65, 66, 67, 0.8)");
  assert.equal(light(SELECTION_PALETTE).surfaceSidebarSelected, "rgba(41, 41, 42, 0.8)");
  assert.equal(light(pluginTheme).surfaceSidebarSelected, "rgba(18, 52, 86, 0.8)");
});

test("patchRenderer makes the page hover the factory's hover glass and glasses the page selection like the sidebar's", () => {
  const { light, dark } = patchedFactories(FACTORIES);
  assert.equal(dark(SELECTION_PALETTE).surfaceHover, "rgba(255, 255, 255, 0.08)");
  assert.equal(dark(SELECTION_PALETTE).surfaceSelected, "rgba(65, 66, 67, 0.8)");
  assert.equal(light(SELECTION_PALETTE).surfaceHover, "rgba(0, 0, 0, 0.06)");
  assert.equal(light(SELECTION_PALETTE).surfaceSelected, "rgba(51, 51, 51, 0.8)");
  assert.equal(light({ ...SELECTION_PALETTE, surfaceSelected: "#123456" }).surfaceSelected, "rgba(18, 52, 86, 0.8)");
});

test("patchRenderer clears the workspace pane in both themes", () => {
  const { light, dark } = patchedFactories(FACTORIES);
  assert.equal(dark(SELECTION_PALETTE).surfaceWorkspace, "rgba(30, 33, 32, 0)");
  assert.equal(light(SELECTION_PALETTE).surfaceWorkspace, "rgba(24, 27, 26, 0)");
});

const META_LINE = String.raw`e.WorkspaceMetaLine=function(e){const t=(0,r(d[11]).c)(11),{items:n,hostBadge:s,workspace:l}=e,c=void 0===l?null:l,u=(0,r(d[14]).usePluginWorkspaceRowBadgeItems)(c?.serverId??null);if(0===n.length&&(!c||0===u.length))return null;let f,h,p;if(t[0]!==s||t[1]!==n){let e;t[3]!==s?(e=(e,t)=>(0,o.jsx)(b,{item:e,hostBadge:s,leading:0===t},e.kind),t[3]=s,t[4]=e):e=t[4],f=n.map(e),t[0]=s,t[1]=n,t[2]=f}else f=t[2];return t[5]!==u||t[6]!==c?(h=c?(0,o.jsx)(r(d[14]).PluginWorkspaceRowBadgeItems,{targets:u,workspaceId:c.workspaceId}):null,t[5]=u,t[6]=c,t[7]=h):h=t[7],t[8]!==f||t[9]!==h?(p=(0,o.jsxs)(r(d[15]).View,{style:H.row,children:[f,h]}),t[8]=f,t[9]=h,t[10]=p):p=t[10],p}`;

type Element = { type: string; props: { style?: unknown; children?: unknown; item?: { kind: string }; leading?: boolean }; key?: string };

function renderMetaRow(src: string): Element {
  const { src: patched, notes } = patchRenderer(src, DEFAULT_TERM);
  assert.ok(notes.includes("ok      workspace labels on their own line (1x)"));
  const jsx = (type: string, props: Element["props"], key?: string): Element => ({ type, props, key });
  const modules = [];
  modules[11] = { c: (size: number) => Array(size).fill(Symbol("empty")) };
  modules[14] = { usePluginWorkspaceRowBadgeItems: () => ["plugin"], PluginWorkspaceRowBadgeItems: "PluginItems" };
  modules[15] = { View: "View" };
  const scope = { r: (module: unknown) => module, d: modules, o: { jsx, jsxs: jsx }, b: "MetaItem", H: { row: "row" } };
  const e: { WorkspaceMetaLine?: (props: object) => Element } = {};
  new Function("e", ...Object.keys(scope), patched)(e, ...Object.values(scope));
  return e.WorkspaceMetaLine!({
    items: [{ kind: "branch" }, { kind: "changeRequest" }, { kind: "labels" }],
    hostBadge: null,
    workspace: { serverId: "s", workspaceId: "w" },
  });
}

function assertLabelsOnOwnLine(root: Element, metaLine: string[]): void {
  assert.deepEqual(root.props.style, { flexDirection: "column", gap: 2, minWidth: 0 });
  const [meta, labels, ...rest] = root.props.children as Element[];
  assert.equal(rest.length, 0);
  assert.equal(meta!.props.style, "row");
  const metaChildren = [meta!.props.children].flat(2) as Element[];
  assert.deepEqual(metaChildren.map((child) => child.key ?? child.type), metaLine);
  assert.equal(labels!.props.style, "row");
  const chip = labels!.props.children as Element;
  assert.equal(chip.type, "MetaItem");
  assert.equal(chip.props.item!.kind, "labels");
  assert.equal(chip.props.leading, true);
}

test("patchRenderer moves the workspace labels under the meta line, plugin items staying on it", () => {
  assertLabelsOnOwnLine(renderMetaRow(META_LINE), ["branch", "changeRequest", "PluginItems"]);
});

test("patchRenderer maps the tab chip backdrops to the glass fills", () => {
  const colors = {
    surface0: "s0",
    surfaceHover: "sh",
    surfaceSelected: "ss",
    surfaceSidebar: "sb",
    surfaceSidebarHover: "sbh",
    surfaceSidebarSelected: "sbs",
  };
  const { src, notes } = patchRenderer(
    "var S={tabFill:t=>({backgroundColor:e.colors[t],uni__dependencies:[0]})};",
    DEFAULT_TERM,
  );
  assert.ok(notes.includes("ok      glass tab fills (1x)"));
  const styles = new Function("e", `${src};return S;`)({ colors }) as {
    tabFill: (backdrop: string) => { backgroundColor: string };
  };
  const fill = (backdrop: string) => styles.tabFill(backdrop).backgroundColor;
  assert.equal(fill("surfaceHover"), "var(--paseo-overlay-fill)");
  assert.equal(fill("surfaceSidebarHover"), "var(--paseo-overlay-fill)");
  assert.equal(fill("surfaceSelected"), "ss");
  assert.equal(fill("surfaceSidebarSelected"), "sbs");
  assert.equal(fill("surface0"), "s0");
});

test("SCRIM_COLOURS.replacement is baked from PANE, not a dead placeholder", () => {
  assert.notEqual(SCRIM_COLOURS.replacement, "");
  assert.ok(String(SCRIM_COLOURS.replacement).includes(PANE));
});

test("a sidebar row's scrim is clear in every state, docked or sliding over the page", () => {
  const tokens = ["surface0", "surface1", "surface2", "surfaceHover", "surfaceSelected", "surfaceSidebar", "surfaceSidebarHover", "surfaceSidebarSelected"];
  const { src } = patchRenderer(`var S={${tokens.map((token) => `${token}:t=>({color:t.colors.${token}})`).join(",")}};`, DEFAULT_TERM);
  const scrim = new Function(`${src};return S;`)() as Record<string, (theme: object) => { color: string }>;
  for (const token of tokens.slice(3)) {
    assert.equal(scrim[token]!({ colors: {} }).color, "transparent", token);
  }
});

test("every BUILD_TABLES patch entry's replacement is a plain string, never a function", () => {
  // BUILD_TABLES is the only input the build fingerprint hashes; a
  // function-valued replacement's actual output would be invisible to it, so
  // a rewrite of the function body would leave the fingerprint unchanged.
  function checkEntry(entry: unknown): void {
    if (!entry || typeof entry !== "object") {
      return;
    }
    if (!("replacement" in entry)) {
      return;
    }
    const label = "label" in entry ? entry.label : undefined;
    assert.equal(
      typeof entry.replacement,
      "string",
      `${JSON.stringify(label ?? entry)} has a non-string replacement`,
    );
  }

  for (const value of Object.values(BUILD_TABLES)) {
    if (Array.isArray(value)) {
      for (const entry of value) {
        checkEntry(entry);
      }
    } else {
      checkEntry(value);
    }
  }
});

// Paseo's daemon rejects a terminal default colour that is not hex ("Must be a
// hex color"); this is its regex.
const DAEMON_HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const TERMINAL_THEMES =
  "function L(t){return{colors:{terminal:{background:t.surface0,foreground:t.foreground,cursor:t.foreground}}}}" +
  "function D(t){return{colors:{terminal:{background:t.surface0,foreground:t.foreground,cursor:t.foreground}}}}";
const DAEMON_COLORS =
  "e.terminalDefaultColorsFromTheme=n;" +
  "function n(o){return{foreground:o.foreground,background:o.background,cursor:o.cursor}}";

type TerminalColors = { background: string; foreground: string; cursor: string };
type TerminalTheme = (palette: Record<string, string>) => { colors: { terminal: TerminalColors } };

function patchedTerminal(bundle: string) {
  const { src, notes } = patchRenderer(bundle, DEFAULT_TERM);
  const exports = new Function("e", `${src};return {L,D${bundle.includes("function n(") ? ",n" : ""}};`)({}) as {
    L: TerminalTheme;
    D: TerminalTheme;
    n?: (colors: TerminalColors) => TerminalColors;
  };
  return { ...exports, notes };
}

const TERMINAL_PALETTE = { surface0: "#161616", foreground: "#f2f4f8" };

test("patchRenderer clears the terminal background as a hex the daemon's schema accepts", () => {
  const { L, D } = patchedTerminal(TERMINAL_THEMES);
  for (const theme of [L, D]) {
    const { background } = theme(TERMINAL_PALETTE).colors.terminal;
    assert.match(background, DAEMON_HEX_COLOR);
    assert.equal(background, "#16161600");
  }
});

test("patchRenderer sends the daemon the opaque terminal background, not the cleared one", () => {
  const { L, n, notes } = patchedTerminal(TERMINAL_THEMES + DAEMON_COLORS);
  assert.ok(notes.includes("ok      terminal default colours for the daemon (1x)"));
  const colors = n!(L(TERMINAL_PALETTE).colors.terminal);
  assert.match(colors.background, DAEMON_HEX_COLOR);
  assert.equal(colors.background, "#161616");
  assert.equal(colors.foreground, "#f2f4f8");
  assert.equal(colors.cursor, "#f2f4f8");
});

test("patchRenderer leaves a translucent terminal background the theme itself chose alone for the daemon", () => {
  const { n } = patchedTerminal(TERMINAL_THEMES + DAEMON_COLORS);
  const colors = n!({ background: "#16161680", foreground: "#fff", cursor: "#fff" });
  assert.equal(colors.background, "#16161680");
});

test("patchRenderer records MISSED when the bundle has no daemon terminal colours to patch", () => {
  const { notes } = patchedTerminal(TERMINAL_THEMES);
  assert.ok(notes.includes("MISSED  terminal default colours for the daemon: target not found"));
});

test("patchRenderer records MISSED when the daemon's terminal colours change shape", () => {
  const { src, notes } = patchRenderer(
    TERMINAL_THEMES + "e.terminalDefaultColorsFromTheme=n;function n(o){return{foreground:o.fg,background:o.bg}}",
    DEFAULT_TERM,
  );
  assert.ok(notes.includes("MISSED  terminal default colours for the daemon: target not found"));
  assert.ok(!src.includes("__paseoSolidHex(o"));
});

// MobilePanelOverlay's style assembly as shipped in Paseo 0.23.0; props become parameters.
const OVERLAY_PANEL =
  "const _e={};_e.MobilePanelOverlay=function(E,H,F,y,V,v){const b=[];let B,J;const q=E?v.dockedPanel:v.panel;" +
  "b[6]!==E||b[7]!==H||b[8]!==F?(B=!E&&(H?{width:F,left:-F}:{width:F,right:-F}),b[6]=E,b[7]=H,b[8]=F,b[9]=B):B=b[9];" +
  "b[10]!==V.panel||b[11]!==y||b[12]!==q||b[13]!==B?(J=[q,B,y,V.panel],b[10]=V.panel,b[11]=y,b[12]=q,b[13]=B,b[14]=J):J=b[14];" +
  "return J};";

type PanelStyles = (docked: boolean, isLeft: boolean, width: number, panelStyle: object, motion: object, styles: object) => unknown[];

function patchedOverlayPanel(bundle: string) {
  const { src, notes } = patchRenderer(bundle, DEFAULT_TERM);
  const panel = new Function(`${src};return _e.MobilePanelOverlay;`)() as PanelStyles;
  return { panel, notes };
}

const PANEL_STYLE = { backgroundColor: "rgba(20, 23, 22, 0)" };
const PANEL_MOTION = { panel: { transform: [] } };
const PANEL_SHEET = { panel: { position: "absolute" }, dockedPanel: { flex: 1 } };

test("patchRenderer paints a sliding panel solid after its own transparent panelStyle", () => {
  const { panel, notes } = patchedOverlayPanel(OVERLAY_PANEL);
  assert.ok(notes.includes("ok      overlay panel fill (1x)"));
  for (const [isLeft, place] of [[true, { width: 480, left: -480 }], [false, { width: 480, right: -480 }]] as const) {
    assert.deepEqual(panel(false, isLeft, 480, PANEL_STYLE, PANEL_MOTION, PANEL_SHEET), [
      PANEL_SHEET.panel,
      place,
      PANEL_STYLE,
      { backgroundColor: "var(--paseo-wash-base)" },
      PANEL_MOTION.panel,
    ]);
  }
});

test("patchRenderer leaves a docked panel's styles without the solid fill", () => {
  const { panel } = patchedOverlayPanel(OVERLAY_PANEL);
  const styles = panel(true, true, 320, PANEL_STYLE, PANEL_MOTION, PANEL_SHEET);
  assert.deepEqual(styles, [PANEL_SHEET.dockedPanel, false, PANEL_STYLE, false, PANEL_MOTION.panel]);
});

test("patchRenderer records MISSED when MobilePanelOverlay's style array changes shape", () => {
  const { src, notes } = patchRenderer(OVERLAY_PANEL.replace("J=[q,B,y,V.panel]", "J=[q,y,V.panel]"), DEFAULT_TERM);
  assert.ok(notes.includes("MISSED  overlay panel fill: target not found"));
  assert.ok(!src.includes("paseo-wash-base"));
});

test("a hovered sidebar row gets the overlay fill whether its sidebar is docked or slides over", () => {
  // the row fills of Paseo 0.23.0's components/sidebar-surface.tsx
  const fills = ["sidebarBase:surfaceSidebar", "sidebarHover:surfaceSidebarHover", "sidebarSelected:surfaceSidebarSelected", "surface0Base:surface0", "surface0Hover:surfaceHover", "surface0Selected:surfaceSelected"];
  const sheet = fills.map((fill) => fill.split(":")).map(([key, token]) => `${key}:{backgroundColor:c.colors.${token},uni__dependencies:[0]}`);
  const { src, notes } = patchRenderer(`var S=c=>({${sheet.join(",")}});`, DEFAULT_TERM);
  assert.ok(notes.includes("ok      overlay sidebar row hover (2x)"), notes.join("\n"));
  const colors = new Proxy({}, { get: (_, token) => token });
  const styles = new Function(`${src};return S;`)()({ colors }) as Record<string, { backgroundColor: string }>;
  assert.deepEqual(
    Object.fromEntries(Object.entries(styles).map(([key, style]) => [key, style.backgroundColor])),
    {
      sidebarBase: "surfaceSidebar",
      sidebarHover: "var(--paseo-overlay-fill)",
      sidebarSelected: "surfaceSidebarSelected",
      surface0Base: "surface0",
      surface0Hover: "var(--paseo-overlay-fill)",
      surface0Selected: "surfaceSelected",
    },
  );
});

test("a closable tab keeps room for its close button with a mouse too, and the button still waits for the hover", () => {
  // TabChip in Paseo 0.23.0: p allowCloseButton, _ revealsWithoutHover, z hovered, S isClosingTab
  const chip = "var T=function(p,w,_,z,S){const N=p&&w.showCloseButton,U=N&&_,Y=N&&(z||_||S);return{room:U,shown:Y}};";
  const { src, notes } = patchRenderer(chip, DEFAULT_TERM);
  assert.ok(notes.includes("ok      tab keeps room for its close button (1x)"), notes.join("\n"));
  const tab = new Function(`${src};return T;`)() as (...args: unknown[]) => { room: boolean; shown: boolean };
  const closable = { showCloseButton: true };
  assert.deepEqual(tab(true, closable, false, false, false), { room: true, shown: false });
  assert.deepEqual(tab(true, closable, false, true, false), { room: true, shown: true });
  assert.deepEqual(tab(true, { showCloseButton: false }, false, true, false), { room: false, shown: false });
  assert.deepEqual(tab(false, closable, true, true, false), { room: false, shown: false });
});

test("a long tab title keeps its stock text width beside the room for the close button", () => {
  const { src, notes } = patchRenderer("var M=(P,_)=>({tabGap:4,minTabWidth:P,maxTabWidth:_});", DEFAULT_TERM);
  assert.ok(notes.includes("ok      tab max width with close button (1x)"), notes.join("\n"));
  const metrics = new Function(`${src};return M;`)() as (min: number, max: number) => object;
  assert.deepEqual(metrics(64, 160), { tabGap: 4, minTabWidth: 64, maxTabWidth: 178 });
});

test("a cut message fades out above Show more, with no cover behind the button", () => {
  const cut = '[data-testid="user-message-preview-control"]';
  const body = (selector: string) => floatingSurfaceRules().find(([s]) => s === selector)?.[1] ?? "";
  assert.match(body(`${cut}:has(> :nth-child(2))`), /background-color: transparent/);
  assert.match(body(`${cut} > :nth-last-child(2)`), /display: none/);
  assert.match(body(`:has(+ ${cut} > :nth-child(2))`), /--paseo-cut: min\(240px, 100% - 18px\);\s*mask-image: linear-gradient\(to bottom, #000 [^;]*, transparent var\(--paseo-cut\)\)/);
});

test("the Sidebar edges styles reach both docked sidebars' lines and Settings' border", () => {
  const rules = floatingSurfaceRules().filter(([selector]) => selector.includes("data-pv-sidebar-edge"));
  const styled = (edge: string, target: string) =>
    rules.filter(([selector]) => selector.includes(`="${edge}"`) && selector.includes(target)).map(([, body]) => body).join("");
  for (const edge of ["shade", "none"]) {
    assert.match(styled(edge, '[data-testid^="dock-divider-"]'), /background: none/, edge);
    assert.match(styled(edge, '[data-testid="settings-sidebar"]'), /border-right-color: transparent/, edge);
  }
  assert.match(styled("ends", '[data-testid^="dock-divider-"]'), /background: linear-gradient/);
  assert.match(styled("ends", '[data-testid="settings-sidebar"]'), /border-image: linear-gradient/);
});

function stylesheetRules(id: string): Array<[string, string]> {
  const { html } = patchIndexHtml("<head></head><body></body>", "0");
  const css = html.match(new RegExp(`<style id="${id}">([\\s\\S]*?)</style>`))![1]!.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m): [string, string] => [m[1]!.trim(), m[2]!]);
}

const floatingSurfaceRules = () => stylesheetRules("paseo-vibrancy-floating-surfaces");
const pluginLooksRules = () => stylesheetRules("paseo-vibrancy-plugin-looks");

function isList(selector: string): string[] {
  return selector.slice(selector.indexOf(":is(") + 4, -1).split(",\n").map((part) => part.trim());
}

const FLOATING_GATE = ':root:not([data-pv-better-paseo="off"])';

for (const [testId, part] of [
  ["details-drawer", "details-panel"],
  ["details-floating", "details-panel"],
  ["details-side", "details-panel"],
] as const) {
  test(`the plugin looks stylesheet gives better-paseo's ${testId} panel the overlay fill over a solid blurred backdrop, under ${part}`, () => {
    const rule = pluginLooksRules().find(([selector]) => selector.includes(`[data-testid="${testId}"]`));
    assert.ok(rule, `${testId} is in a rule`);
    assert.ok(rule[0].startsWith(`${FLOATING_GATE}:not([data-pv-better-paseo-${part}="stock"]) :is(`), rule[0]);
    assert.match(rule[1], /background-color:\s*var\(--paseo-overlay-fill\)\s*!important/);
    assert.match(rule[1], /backdrop-filter:\s*var\(--paseo-floating-blur\)\s*!important/);
  });
}

test("the plugin looks stylesheet gives better-paseo's link card the overlay fill through --bg and a solid blurred backdrop, under hover cards", () => {
  const rule = pluginLooksRules().find(([selector]) => selector.endsWith("[data-bclinkcard]"));
  assert.ok(rule, "[data-bclinkcard] is in a rule");
  assert.ok(rule[0].startsWith(`${FLOATING_GATE}:not([data-pv-better-paseo-hover-cards="stock"]) `), rule[0]);
  assert.match(rule[1], /--bg:\s*var\(--paseo-overlay-fill\)\s*!important/);
  assert.match(rule[1], /backdrop-filter:\s*var\(--paseo-floating-blur\)\s*!important/);
});

for (const [hook, part] of [
  ['[data-testid="work-step-sticky-fill"]', "details-panel"],
  ['[data-testid="timeline-image-expand"]:not(:active)', "floating-buttons"],
  ['[data-testid="preview-line-numbers"][style*="position: sticky"]', "floating-buttons"],
  ['[popover]:not([data-testid]) > div:has(> div > div > [role="radiogroup"])', "menus"],
  ['[popover]:not([data-testid]):has(> div > div > input)', "menus"],
  ['[data-bcroot] :is([role="button"], [role="img"]) + div > div[style*="box-shadow"]:has(> div[dir="auto"]:only-child)', "menus"],
  ['[data-testid="hover-tip"] > div', "menus"],
  ['[data-testid="sidebar-file-panel"]', "board-tips"],
  ['[data-testid="board-release-notice"]', "board-tips"],
] as const) {
  test(`the plugin looks stylesheet gives better-paseo's ${hook} the overlay fill over a solid blurred backdrop, under ${part}`, () => {
    const rule = pluginLooksRules().find(([selector]) => isList(selector).includes(hook));
    assert.ok(rule, `${hook} is in a rule`);
    assert.ok(rule[0].startsWith(`${FLOATING_GATE}:not([data-pv-better-paseo-${part}="stock"]) :is(`), rule[0]);
    assert.match(rule[1], /background-color:\s*var\(--paseo-overlay-fill\)\s*!important/);
    assert.match(rule[1], /backdrop-filter:\s*var\(--paseo-floating-blur\)\s*!important/);
  });
}

test("the popups #root holds itself announce themselves by the animation the popup script listens for", () => {
  const css = `${FLOATING_SURFACES_CSS}${PLUGIN_LOOKS_CSS}`;
  const name = POPUP_CUT_SCRIPT.match(/animationName !== "([^"]+)"/)![1]!;
  assert.match(css, new RegExp(`@keyframes ${name} \\{`));
  const announced = Array.from(css.matchAll(new RegExp(`:is\\(([^{]*)\\)::after \\{[^}]*animation: ${name} 1ms`, "g")), (match) => match[1]).join(", ");
  for (const popup of ['[data-testid="menu-panel"]', '[data-testid="menu-submenu-panel"]', '[data-testid="composer-autocomplete-popover"] > *']) {
    assert.ok(announced.includes(popup), popup);
  }
});

test("Paseo's own floating surfaces stay in the floating-surfaces stylesheet, and none of better-paseo's are left in it", () => {
  const selectors = floatingSurfaceRules().map(([selector]) => selector).join("\n");
  assert.ok(selectors.includes('[role="dialog"]'));
  for (const group of Object.values(FLOATING_GROUPS)) {
    for (const selector of group.selectors) {
      assert.ok(!selectors.includes(selector), `${selector} moved to the gated rules`);
    }
  }
  assert.ok(!selectors.includes("data-bc"));
});

test("a sidebar row fades its title and hides its counts under every control Paseo draws over its end", () => {
  const badge = '(0,u.jsx)(r(d[20]).View,{style:A.shortcutBadgeOverlay,pointerEvents:"none",children:C})';
  const { src, notes } = patchRenderer(badge, DEFAULT_TERM);
  assert.ok(notes.includes("ok      row shortcut id (1x)"), notes.join("\n"));
  const shortcutId = src.match(/shortcutBadgeOverlay,testID:"([^"]+)",pointerEvents:"none"/)?.[1];
  assert.ok(shortcutId, src);

  const id = (prefix: string) => `:is([data-testid^="${prefix}"])`;
  const row = `[data-testid="wide-shell"] ${id("sidebar-workspace-row-")}`;
  const title = id("sidebar-workspace-title-");
  const body = (selector: string) => floatingSurfaceRules().find(([s]) => s === selector)?.[1] ?? "";
  const covered = `${row}:has(:is([data-testid^="sidebar-workspace-kebab-"], [data-testid^="workspace-archive-pending-indicator"], [data-testid^="${shortcutId}"]))`;

  assert.match(body(`${row} :has(> ${title})`), /container-type: inline-size/);
  const { html } = patchIndexHtml("<head></head><body></body>", "0");
  assert.ok(html.includes(`@media (hover: hover) and (pointer: fine) {\n        ${row} :has(> ${title})`), "applies with a mouse");
  assert.match(body(`${covered} ${title}`), /mask-image: linear-gradient\(to right, #000 calc\(100cqw - var\(--paseo-row-end, 22px\) - 24px\), transparent calc\(100cqw - var\(--paseo-row-end, 22px\)\)\)/);
  const archiveClear = body(`${row}:has(${id("sidebar-workspace-archive-button-")})`).match(/--paseo-row-end: (\d+)px/)?.[1];
  const ARCHIVE_AND_KEBAB_PX = 26 + 18;
  assert.ok(Number(archiveClear) >= ARCHIVE_AND_KEBAB_PX, `the title clears both buttons (${archiveClear}px)`);
  const counts = floatingSurfaceRules().find(([s]) => s.startsWith(covered) && s.includes("sidebar-workspace-diff-stat"));
  assert.match(counts?.[1] ?? "", /opacity: 0/);
  for (const count of ["timestamp", "waiting-count-", "heartbeat-count-"]) {
    assert.ok(counts?.[0].includes(`[data-testid^="sidebar-workspace-${count}"]`), count);
  }
});

test("tabs that overflow their row fade at its ends instead of under Paseo's opaque shades, and tabs that fit do not", () => {
  const body = (selector: string) => floatingSurfaceRules().find(([s]) => s === selector)?.[1] ?? "";
  assert.match(body('[data-testid^="workspace-tabs-scroll-shade-"]'), /display: none;/);
  const scrolling = body('[data-testid="workspace-tabs-scroll"]:not(:has([data-testid="workspace-new-tab-button"]))');
  assert.match(scrolling, /mask-image: linear-gradient\(to right,/);
  // the shorthand resets the timeline and the range, so they come after it
  assert.match(scrolling, /animation: [^;]*fade-start[^;]*fade-end[^;]*;\s*animation-timeline: scroll\(self inline\);\s*animation-range: /);
  const { html } = patchIndexHtml("<head></head><body></body>", "0");
  for (const [name] of html.matchAll(/--paseo-scroll-fade-\w+/g)) {
    assert.ok(html.includes(`@property ${name} {`) && html.includes(`@keyframes ${name.slice(2)} {`), `${name} is animated`);
  }
});

test("the card's tabs give up its insets, and the \"+\" after them keeps its width", () => {
  const fitted = ':root[data-pv-top-bar="card"] [data-testid="workspace-tabs-scroll"]:has([data-testid="workspace-new-tab-button"])';
  const body = (selector: string) => floatingSurfaceRules().find(([s]) => s === selector)?.[1] ?? "";
  assert.match(body(`${fitted} > div`), /flex-shrink: 1;\s*padding-right: 0;/);
  assert.match(body(`${fitted} > div > :last-child`), /padding-right: 0;/);
  assert.match(body(`${fitted} > div > div`), /min-width: 0;/);
  assert.match(body(`${fitted} [data-testid^="workspace-tab-"]`), /min-width: 0;\s*max-width: 100%;/);
});

test("the composer on the 0.22.3 nightlies, whose gap and border come from constants, is glass", () => {
  const code =
    'inputWrapper:{flexShrink:1,flexDirection:"column",gap:r(_d[51]).COMPOSER_ROW_GAP,backgroundColor:e.colors.surface1,borderWidth:r(_d[51]).COMPOSER_BORDER_WIDTH,borderColor:e.colors.border}';
  const { src, notes } = patchRenderer(code, DEFAULT_TERM);
  assert.ok(notes.includes("ok      glass composer (1x)"), notes.join("\n"));
  assert.ok(!src.includes("e.colors.surface1"));
  assert.match(src, /gap:r\(_d\[51\]\)\.COMPOSER_ROW_GAP,backgroundColor:"[^"]+",backdropFilter:"[^"]+",borderWidth:r\(_d\[51\]\)\.COMPOSER_BORDER_WIDTH,borderColor:e\.colors\.border\}$/);
});
