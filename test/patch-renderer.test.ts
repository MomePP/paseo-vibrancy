import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { patchIndexHtml, patchRenderer, rendererPath } from "../server/patch-renderer.ts";
import { PatchCountError } from "../server/patch-engine.ts";
import { BUILD_TABLES, PANE, SCRIM_COLOURS } from "../server/renderer-patches.ts";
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

test("patchRenderer substitutes an explicit font family and size into terminal metrics (both sites)", () => {
  const src =
    'cursorStyle:"bar",fontFamily:(0,a.resolveTerminalFontFamily)(b.fontFamily),fontSize:(0,a.resolveTerminalFontSize)(b.fontSize),lineHeight:1,' +
    "c.options.fontFamily=(0,a.resolveTerminalFontFamily)(b.fontFamily),c.options.fontSize=(0,a.resolveTerminalFontSize)(b.fontSize)";
  const term: TermMetrics = { ...DEFAULT_TERM, fontFamily: "Maple Mono NF", fontSize: 14 };
  const { src: patched, notes } = patchRenderer(src, term);
  assert.ok(patched.includes('fontFamily:"Maple Mono NF"'));
  assert.ok(patched.includes("fontSize:14"));
  assert.ok(patched.includes("fontWeight:400,fontWeightBold:600,"));
  assert.ok(patched.includes('c.options.fontFamily="Maple Mono NF"'));
  assert.ok(patched.includes("c.options.fontSize=14"));
  assert.ok(notes.some((n) => n.startsWith("ok      terminal metrics (")));
  assert.ok(notes.some((n) => n.startsWith("ok      terminal metrics (settings sync)")));
});

test("patchRenderer skips the settings-sync site when fontFamily and fontSize are both null", () => {
  const src =
    'cursorStyle:"bar",fontFamily:(0,a.resolveTerminalFontFamily)(b.fontFamily),fontSize:(0,a.resolveTerminalFontSize)(b.fontSize),lineHeight:1,';
  const term: TermMetrics = { ...DEFAULT_TERM, fontFamily: null, fontSize: null };
  const { notes } = patchRenderer(src, term);
  assert.ok(!notes.some((n) => n.includes("settings sync")));
});

test("rendererPath resolves the single hashed bundle index.html references", () => {
  const app = mkdtempSync(join(tmpdir(), "vibrancy-renderer-path-"));
  try {
    const webDist = join(resourcesDir(app), "app-dist");
    const jsDir = join(webDist, "_expo", "static", "js", "web");
    mkdirSync(jsDir, { recursive: true });
    writeFileSync(join(webDist, "index.html"), '<script src="/_expo/static/js/web/index-abc123.js"></script>');
    writeFileSync(join(jsDir, "index-abc123.js"), "// bundle");
    assert.equal(rendererPath(app), join(jsDir, "index-abc123.js"));
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
});

test("rendererPath throws when index.html references a bundle missing on disk", () => {
  const app = mkdtempSync(join(tmpdir(), "vibrancy-renderer-path-"));
  try {
    const webDist = join(resourcesDir(app), "app-dist");
    mkdirSync(webDist, { recursive: true });
    writeFileSync(join(webDist, "index.html"), '<script src="/_expo/static/js/web/index-abc123.js"></script>');
    assert.throws(() => rendererPath(app), /missing on disk/);
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
});

test("patchIndexHtml rewrites the flash guard into the live color-mix wash and injects the floating-surfaces style", () => {
  const html = '<head><style>html,\n body { background-color: #181b1a; }</style></head><body><div id="root"></div></body>';
  const { html: patched, notes } = patchIndexHtml(html, "0 0 0 10px");
  assert.ok(
    patched.includes(
      "body { --paseo-wash-base: var(--colors-surface1, #181b1a); background-color: color-mix(in srgb, var(--paseo-wash-base) calc(var(--paseo-tint, 0.85) * 100%), transparent);",
    ),
  );
  assert.ok(patched.indexOf('<style id="paseo-vibrancy-floating-surfaces">') < patched.indexOf("</head>"));
  assert.ok(patched.includes("padding: 0 0 0 10px;"));
  assert.deepEqual(notes, [
    "ok      window wash (1x)",
    "ok      glass floating surfaces (1x)",
    "ok      solid floating backdrop (1x)",
  ]);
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
  assert.ok(notes[2]!.startsWith("MISSED  solid floating backdrop"));
});

test("patchRenderer swaps the resize handle's accent to the subtle token in both occurrences", () => {
  const src =
    '[h.highlight,"horizontal"===v?h.highlightHorizontal:h.highlightVertical,' +
    "{backgroundColor:t.colors.accent}],[v,t.colors.accent]";
  const { src: patched, notes } = patchRenderer(src, DEFAULT_TERM);
  assert.ok(patched.includes("{backgroundColor:t.colors.surface4}],[v,t.colors.surface4]"));
  assert.ok(!patched.includes("t.colors.accent"));
  assert.ok(notes.some((n) => n.startsWith("ok      subtle resize handle")));
});

test("patchRenderer patches the synced loader tick and kick behind a long word run in well under a second", () => {
  // 80k chars took the unanchored patterns ~6 s each; anchored they take < 1 ms.
  const src =
    "x".repeat(80_000) +
    ";a.value!==b&&(a.value=b),requestAnimationFrame(c);d.value=e.value,requestAnimationFrame(f)";
  const started = performance.now();
  const { src: patched, notes } = patchRenderer(src, DEFAULT_TERM);
  const elapsed = performance.now() - started;
  assert.ok(patched.endsWith(";a.value!==b&&(a.value=b),setTimeout(c,80);d.value=e.value,setTimeout(f,80)"));
  assert.ok(notes.includes("ok      idle frame rate: synced loader tick (1x)"));
  assert.ok(notes.includes("ok      idle frame rate: synced loader kick (1x)"));
  assert.ok(elapsed < 1000, `took ${elapsed.toFixed(0)} ms`);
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

// Paseo 0.13's toolchain (Expo 57) emits object spread natively where 0.12's
// emitted `Object.assign({...}, theme.shadow.md)`.
const SPREAD_SURFACES =
  'toast:{alignSelf:"center",maxWidth:"100%",gap:e.spacing[2],backgroundColor:e.colors.surface0,borderRadius:e.borderRadius["2xl"],...e.shadow.md},' +
  'inputWrapper:{flexShrink:1,flexDirection:"column",gap:e.spacing[3],backgroundColor:e.colors.surface1,borderWidth:e.borderWidth[1],borderColor:e.colors.borderAccent},' +
  'scrollToBottomButton:{width:48,height:48,borderRadius:24,backgroundColor:e.colors.surface2,alignItems:"center",...e.shadow.sm},' +
  "detailCard:{backgroundColor:t.colors.surface1,borderWidth:t.borderWidth[1],borderColor:t.colors.borderAccent,...t.shadow.md}," +
  'container:{flexShrink:1,minHeight:0,backgroundColor:t.colors.surface1,borderWidth:t.borderWidth[1],borderColor:t.colors.borderAccent,borderRadius:t.borderRadius.lg,overflow:"hidden",...t.shadow.md}';

test("patchRenderer glasses the floating surfaces Paseo 0.13 writes with object spread", () => {
  const { notes } = patchRenderer(SPREAD_SURFACES, DEFAULT_TERM);
  for (const label of [
    "glass toast pill",
    "glass composer",
    "glass scroll-to-bottom button",
    "glass autocomplete detail card",
    "glass autocomplete list",
  ]) {
    assert.ok(notes.includes(`ok      ${label} (1x)`), label);
  }
});

const AUTOCOMPLETE_0_14 =
  'detailCard:{flexShrink:1,minHeight:0,overflow:"hidden",backgroundColor:t.colors.surface1,borderWidth:t.borderWidth[1],borderColor:t.colors.borderAccent,borderRadius:t.borderRadius.lg,...t.shadow.md},' +
  'container:{flexShrink:1,minHeight:46,backgroundColor:t.colors.surface1,borderWidth:t.borderWidth[1],borderColor:t.colors.borderAccent,borderRadius:t.borderRadius.lg,overflow:"hidden",...t.shadow.md}';

test("patchRenderer glasses the autocomplete list and detail card Paseo 0.14 reshaped", () => {
  const { src, notes } = patchRenderer(AUTOCOMPLETE_0_14, DEFAULT_TERM);
  for (const label of ["glass autocomplete detail card", "glass autocomplete list"]) {
    assert.ok(notes.includes(`ok      ${label} (1x)`), label);
  }
  assert.equal(src.includes("colors.surface1"), false, "both surfaces lose the opaque fill");
  assert.equal(src.match(/backdropFilter:/g)?.length, 2);
  assert.equal(src.match(/borderWidth:0,/g)?.length, 2);
});

test("patchRenderer notes the detail card Paseo 0.16 removed as absent, not MISSED", () => {
  const autocomplete016 = AUTOCOMPLETE_0_14.slice(AUTOCOMPLETE_0_14.indexOf("container:"));
  const { notes } = patchRenderer(autocomplete016, DEFAULT_TERM);
  assert.ok(notes.includes("absent  glass autocomplete detail card: not in this Paseo"));
  assert.ok(notes.includes("ok      glass autocomplete list (1x)"));
  assert.ok(!notes.some((n) => n.startsWith("MISSED  glass autocomplete")));
});

const RESOLVER_0_15 =
  'function({workspace:t,trailing:o,hasArchiveAction:n,isHovered:s,isTouchPlatform:c,showShortcut:l}){const u=(0,w.hasSidebarWorkspaceTrailing)({workspace:t,trailing:o}),p=Boolean(n&&(s||c))&&!l,h=u&&!(n&&c);let S="absent";h&&(S=l?"hidden":"visible");return{trailingPresentation:S,showKebab:p,showScrim:p&&s,renderSlot:n||u,reserveSlotWidth:h||n&&c}}';
const RESOLVER_0_16 = RESOLVER_0_15.replace("showKebab:p,", "showKebab:p,showArchiveButton:p&&s&&!c,");

type Resolver = (input: { isHovered: boolean; isTouchPlatform: boolean; showShortcut: boolean }) => {
  trailingPresentation: string;
  showArchiveButton: boolean;
};

function patchedResolver(src: string): Resolver {
  const fn = src.slice(src.indexOf("function({workspace"));
  const resolve = new Function("w", `return ${fn}`)({ hasSidebarWorkspaceTrailing: () => true });
  return (input) => resolve({ workspace: {}, trailing: {}, hasArchiveAction: true, ...input });
}

test("patchRenderer hides a sidebar row's diff stat while Paseo 0.16's archive button covers it", () => {
  const { src, notes } = patchRenderer(RESOLVER_0_16, DEFAULT_TERM);
  assert.ok(notes.includes("ok      archive button hides diff stat (1x)"));
  const resolve = patchedResolver(src);
  const hovered = resolve({ isHovered: true, isTouchPlatform: false, showShortcut: false });
  assert.equal(hovered.showArchiveButton, true);
  assert.equal(hovered.trailingPresentation, "hidden");
  assert.equal(resolve({ isHovered: false, isTouchPlatform: false, showShortcut: false }).trailingPresentation, "visible");
  assert.equal(resolve({ isHovered: false, isTouchPlatform: false, showShortcut: true }).trailingPresentation, "hidden");
});

test("patchRenderer notes the archive button as absent on a Paseo without one", () => {
  const { src, notes } = patchRenderer(RESOLVER_0_15, DEFAULT_TERM);
  assert.ok(notes.includes("absent  archive button hides diff stat: not in this Paseo"));
  assert.ok(src.endsWith(RESOLVER_0_15));
});

const DIFF_SCROLL_BLIT_0_16 =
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
  const { src, notes } = patchRenderer(DIFF_SCROLL_BLIT_0_16, DEFAULT_TERM);
  assert.ok(notes.includes("ok      clear diff canvas before scroll (1x)"));
  for (const nextTop of [540, 460]) {
    assert.deepEqual(scrollDiffCanvas(src, nextTop), ["clearRect 0,0,200,600", "drawImage"], `nextTop ${nextTop}`);
  }
});

test("patchRenderer notes the diff scroll as absent on a Paseo whose diff canvas never scrolls its pixels", () => {
  const { notes } = patchRenderer("headerActiveSurface:e.colors.surface1,", DEFAULT_TERM);
  assert.ok(notes.includes("absent  clear diff canvas before scroll: not in this Paseo"));
});

const FACTORIES_0_15 =
  "function k(t){return{surfaceSidebarSelected:t.surface4,surfaceWorkspace:t.surface0}}" +
  "function O(t){return{surfaceSidebarSelected:t.surface2,surfaceWorkspace:t.surface1}}";
const FACTORIES_0_16 =
  'function k(t){const c=(0,n.deriveSurfaceStates)(t.surfaceSidebar,t.foreground,"light");return{surface0:t.surface0,surfaceSidebar:t.surfaceSidebar,surfaceSidebarHover:t.surfaceSidebarHover??c.hover,surfaceSidebarSelected:t.surfaceSidebarSelected??c.selected,surfaceWorkspace:t.surface0}}' +
  'function O(t){const c=t.foreground??"#fafafa",f=(0,n.deriveSurfaceStates)(t.surfaceSidebar,c,"dark");return{surface0:t.surface0,surfaceSidebar:t.surfaceSidebar,surfaceSidebarHover:t.surfaceSidebarHover??f.hover,surfaceSidebarSelected:t.surfaceSidebarSelected??f.selected,surfaceWorkspace:t.surface1}}';

type Factory = (palette: Record<string, string>) => { surfaceSidebarSelected: string };

function patchedFactories(factories: string): { light: Factory; dark: Factory } {
  const { src, notes } = patchRenderer(factories, DEFAULT_TERM);
  assert.ok(notes.includes("ok      glass selection (dark) (1x)"));
  assert.ok(notes.includes("ok      glass selection (light) (1x)"));
  const derive = { deriveSurfaceStates: () => ({ hover: "#202020", selected: "#29292a" }) };
  const [light, dark] = new Function("n", `${src};return [k,O];`)(derive) as [Factory, Factory];
  return { light, dark };
}

const SELECTION_PALETTE = { surface2: "#262626", surface3: "#414243", surface4: "#565758", surfaceSidebar: "#161616" };

test("patchRenderer glasses the selection with the palette tokens Paseo 0.15 selects with", () => {
  const { light, dark } = patchedFactories(FACTORIES_0_15);
  assert.equal(dark(SELECTION_PALETTE).surfaceSidebarSelected, "rgba(65, 66, 67, 0.8)");
  assert.equal(light(SELECTION_PALETTE).surfaceSidebarSelected, "rgba(86, 87, 88, 0.8)");
});

test("patchRenderer glasses Paseo 0.16's derived selection, stepping dark themes up to surface3", () => {
  const { light, dark } = patchedFactories(FACTORIES_0_16);
  const pluginTheme = { ...SELECTION_PALETTE, surfaceSidebarSelected: "#123456" };
  assert.equal(dark(SELECTION_PALETTE).surfaceSidebarSelected, "rgba(65, 66, 67, 0.8)");
  assert.equal(dark(pluginTheme).surfaceSidebarSelected, "rgba(65, 66, 67, 0.8)");
  assert.equal(light(SELECTION_PALETTE).surfaceSidebarSelected, "rgba(41, 41, 42, 0.8)");
  assert.equal(light(pluginTheme).surfaceSidebarSelected, "rgba(18, 52, 86, 0.8)");
});

const META_ROW_0_15 = String.raw`e.WorkspaceMetaRow=function(c){const o=(0,s.c)(14),{hostBadge:p}=c,P=(0,j.selectMetaRowItems)(c);let L,W,B,R;L=t.View,W=Z.row,o[12]!==p?(B=(t,s)=>(0,I.jsxs)(l.Fragment,{children:[s>0?(0,I.jsx)(n.Text,{style:Z.separator,children:"\xb7"}):null,(0,I.jsx)(O,{item:t,hostBadge:p,leading:0===s})]},t.kind),o[12]=p,o[13]=B):B=o[13],R=P.map(B);return(0,I.jsx)(L,{style:W,children:R})}`;
const META_ROW_0_16 = String.raw`e.WorkspaceMetaRow=function(c){const o=(0,s.c)(11),{currentBranch:u,projectName:h,hostBadge:p,prHint:f,serviceSummary:k,labels:S,workspace:x,backdrop:y}=c,_=void 0===S?D:S,v=void 0===x?null:x,{rowItems:z,checksDisplay:H}=(0,b.useSidebarMetaPreferences)(),P=(0,j.selectMetaRowItems)({currentBranch:u,projectName:h,hasHostBadge:null!==p,prHint:f,serviceSummary:k,labels:_,visible:z,checksDisplay:H}),T=(0,w.usePluginWorkspaceRowBadgeItems)(v?.serverId??null);if(0===P.length&&(!v||0===T.length))return null;const L=t.View,W=Z;let B;o[0]!==y||o[1]!==p?(B=(t,s)=>(0,I.jsxs)(l.Fragment,{children:[s>0?(0,I.jsx)(n.Text,{style:[Z.separator,"surfaceSidebarHover"===y&&Z.separatorHovered,"surfaceSidebarSelected"===y&&Z.separatorSelected],children:"\xb7"}):null,(0,I.jsx)(O,{item:t,hostBadge:p,leading:0===s})]},t.kind),o[0]=y,o[1]=p,o[2]=B):B=o[2];const R=P.map(B);let E,M;o[3]!==T||o[4]!==v?(E=v?(0,I.jsx)(w.PluginWorkspaceRowBadgeItems,{targets:T,workspaceId:v.workspaceId}):null,o[3]=T,o[4]=v,o[5]=E):E=o[5];o[6]!==L||o[7]!==W.row||o[8]!==R||o[9]!==E?(M=(0,I.jsxs)(L,{style:W.row,children:[R,E]}),o[6]=L,o[7]=W.row,o[8]=R,o[9]=E,o[10]=M):M=o[10];return M}`;

type Element = { type: string; props: { style?: unknown; children?: unknown; item?: { kind: string }; leading?: boolean }; key?: string };

function renderMetaRow(src: string): Element {
  const { src: patched, notes } = patchRenderer(src, DEFAULT_TERM);
  assert.ok(notes.includes("ok      workspace labels on their own line (1x)"));
  const jsx = (type: string, props: Element["props"], key?: string): Element => ({ type, props, key });
  const scope = {
    s: { c: (size: number) => Array(size).fill(Symbol("empty")) },
    t: { View: "View" },
    n: { Text: "Text" },
    l: { Fragment: "Fragment" },
    I: { jsx, jsxs: jsx },
    Z: { row: "row", separator: "separator" },
    O: "MetaItem",
    D: [],
    b: { useSidebarMetaPreferences: () => ({ rowItems: {}, checksDisplay: "icon" }) },
    j: { selectMetaRowItems: () => [{ kind: "branch" }, { kind: "changeRequest" }, { kind: "labels" }] },
    w: { usePluginWorkspaceRowBadgeItems: () => ["plugin"], PluginWorkspaceRowBadgeItems: "PluginItems" },
  };
  const e: { WorkspaceMetaRow?: (props: object) => Element } = {};
  new Function("e", ...Object.keys(scope), patched)(e, ...Object.values(scope));
  return e.WorkspaceMetaRow!({ hostBadge: null, backdrop: "surfaceSidebar", workspace: { serverId: "s", workspaceId: "w" } });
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

test("patchRenderer moves the workspace labels under the meta line on Paseo 0.15", () => {
  assertLabelsOnOwnLine(renderMetaRow(META_ROW_0_15), ["branch", "changeRequest"]);
});

test("patchRenderer moves the workspace labels under the meta line on Paseo 0.16, plugin items staying on it", () => {
  assertLabelsOnOwnLine(renderMetaRow(META_ROW_0_16), ["branch", "changeRequest", "PluginItems"]);
});

test("patchRenderer maps Paseo 0.13's tab chip backdrops to the glass fills", () => {
  const colors = {
    surface1: "s1",
    surface2: "s2",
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
  assert.equal(fill("surface1"), "var(--paseo-overlay-fill)");
  assert.equal(fill("surfaceSidebarHover"), "var(--paseo-overlay-fill)");
  assert.equal(fill("surface2"), "sbs");
  assert.equal(fill("surfaceSidebarSelected"), "sbs");
  assert.equal(fill("surfaceSidebar"), "sb");
});

test("SCRIM_COLOURS.replacement is baked from PANE, not a dead placeholder", () => {
  assert.notEqual(SCRIM_COLOURS.replacement, "");
  assert.ok(String(SCRIM_COLOURS.replacement).includes(PANE));
});

test("every BUILD_TABLES patch entry's replacement is a plain string, never a function", () => {
  // BUILD_TABLES is the only input the build fingerprint hashes; a
  // function-valued replacement's actual output would be invisible to it, so
  // a rewrite of the function body would leave the fingerprint unchanged.
  function checkEntry(entry: unknown): void {
    if (!entry || typeof entry !== "object") {
      return;
    }
    if ("variants" in entry && Array.isArray(entry.variants)) {
      entry.variants.forEach(checkEntry);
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
// Paseo 0.18's `terminalDefaultColorsFromTheme`.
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

test("patchRenderer notes the daemon's terminal colours as absent on a Paseo that never sends them", () => {
  const { notes } = patchedTerminal(TERMINAL_THEMES);
  assert.ok(notes.includes("absent  terminal default colours for the daemon: not in this Paseo"));
});

test("patchRenderer records MISSED when the daemon's terminal colours change shape", () => {
  const { src, notes } = patchRenderer(
    TERMINAL_THEMES + "e.terminalDefaultColorsFromTheme=n;function n(o){return{foreground:o.fg,background:o.bg}}",
    DEFAULT_TERM,
  );
  assert.ok(notes.includes("MISSED  terminal default colours for the daemon: target not found"));
  assert.ok(!src.includes("__paseoSolidHex(o"));
});

// MobilePanelOverlay's style assembly as shipped in Paseo 0.18.2; props become parameters.
const OVERLAY_PANEL =
  "const _e={};_e.MobilePanelOverlay=function(B,G,W,z,U,Y){const M=[];let Z,ee;" +
  "M[2]!==B||M[3]!==G?(Z=!B&&{width:G},M[2]=B,M[3]=G,M[4]=Z):Z=M[4];" +
  "M[5]!==W||M[6]!==z||M[7]!==U||M[8]!==Y||M[9]!==Z?(ee=[U,Y,Z,W,z],M[5]=W,M[6]=z,M[7]=U,M[8]=Y,M[9]=Z,M[10]=ee):ee=M[10];" +
  "return ee};";

type PanelStyles = (docked: boolean, width: number, panelStyle: object, animated: object, panel: object, side: object) => unknown[];

function patchedOverlayPanel(bundle: string) {
  const { src, notes } = patchRenderer(bundle, DEFAULT_TERM);
  const panel = new Function(`${src};return _e.MobilePanelOverlay;`)() as PanelStyles;
  return { panel, notes };
}

const PANEL_STYLE = { backgroundColor: "rgba(20, 23, 22, 0)" };
const PANEL_BASE = { position: "absolute" };
const PANEL_SIDE = { right: 0 };
const PANEL_ANIMATED = { transform: [] };

test("patchRenderer paints a sliding panel solid after its own transparent panelStyle", () => {
  const { panel, notes } = patchedOverlayPanel(OVERLAY_PANEL);
  assert.ok(notes.includes("ok      overlay panel fill (1x)"));
  assert.deepEqual(panel(false, 480, PANEL_STYLE, PANEL_ANIMATED, PANEL_BASE, PANEL_SIDE), [
    PANEL_BASE,
    PANEL_SIDE,
    { width: 480 },
    PANEL_STYLE,
    { backgroundColor: "var(--paseo-wash-base)" },
    PANEL_ANIMATED,
  ]);
});

test("patchRenderer leaves a docked panel's styles without the solid fill", () => {
  const { panel } = patchedOverlayPanel(OVERLAY_PANEL);
  const styles = panel(true, 320, PANEL_STYLE, PANEL_ANIMATED, PANEL_BASE, PANEL_SIDE);
  assert.deepEqual(styles, [PANEL_BASE, PANEL_SIDE, false, PANEL_STYLE, false, PANEL_ANIMATED]);
});

test("patchRenderer notes the overlay panel as absent on a Paseo without MobilePanelOverlay", () => {
  const { notes } = patchRenderer("allowTransparency:!1", DEFAULT_TERM);
  assert.ok(notes.includes("absent  overlay panel fill: not in this Paseo"));
});

test("patchRenderer records MISSED when MobilePanelOverlay's style array changes shape", () => {
  const { src, notes } = patchRenderer(OVERLAY_PANEL.replace("ee=[U,Y,Z,W,z]", "ee=[U,Y,W,z]"), DEFAULT_TERM);
  assert.ok(notes.includes("MISSED  overlay panel fill: target not found"));
  assert.ok(!src.includes("paseo-wash-base"));
});

function floatingSurfaceRules(): Array<[string, string]> {
  const { html } = patchIndexHtml("<head></head><body></body>", "0");
  const css = html.match(/<style id="paseo-vibrancy-floating-surfaces">([\s\S]*?)<\/style>/)![1]!.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m): [string, string] => [m[1]!.trim(), m[2]!]);
}

for (const testId of ["details-drawer", "details-floating", "details-side"]) {
  test(`the floating surfaces stylesheet gives better-paseo's ${testId} panel the overlay fill over a solid blurred backdrop`, () => {
    const rule = floatingSurfaceRules().find(([selector]) => selector.includes(`[data-testid="${testId}"]`));
    assert.ok(rule, `${testId} is in a rule`);
    assert.match(rule[1], /background-color:\s*var\(--paseo-overlay-fill\)\s*!important/);
    assert.match(rule[1], /backdrop-filter:[^;]*url\(#paseo-vibrancy-solid-backdrop\)\s*!important/);
  });
}

// better-paseo's link and file hover card draws in a shadow root and fills .card from --bg on its host,
// which carries surface0; the host's variable and blur are the only handle from the document.
test("the floating surfaces stylesheet gives better-paseo's link card the overlay fill through --bg and a solid blurred backdrop", () => {
  const rule = floatingSurfaceRules().find(([selector]) => selector.includes("[data-bclinkcard]"));
  assert.ok(rule, "[data-bclinkcard] is in a rule");
  assert.match(rule[1], /--bg:\s*var\(--paseo-overlay-fill\)\s*!important/);
  assert.match(rule[1], /backdrop-filter:[^;]*url\(#paseo-vibrancy-solid-backdrop\)\s*!important/);
});

// Surfaces inside better-paseo's own panels and settings screen that paint surface0 over content:
// the sticky step header of the Work panel, the expand button on an image, the sticky line-number
// gutter of an unwrapped preview, and the two settings pop-ups (a select list and the language
// picker), which are top-layer cards without a test id.
for (const hook of [
  '[data-testid="work-step-sticky-fill"]',
  '[data-testid="timeline-image-expand"]:not(:active)',
  '[data-testid="preview-line-numbers"][style*="position: sticky"]',
  '[popover]:not([data-testid]) > div:has(> div > div > [role="radiogroup"])',
  '[popover]:not([data-testid]):has(> div > div > input)',
]) {
  test(`the floating surfaces stylesheet gives better-paseo's ${hook} the overlay fill over a solid blurred backdrop`, () => {
    const rule = floatingSurfaceRules().find(([selector]) => selector.split(",\n").some((s) => s.trim() === hook));
    assert.ok(rule, `${hook} is in a rule`);
    assert.match(rule[1], /background-color:\s*var\(--paseo-overlay-fill\)\s*!important/);
    assert.match(rule[1], /backdrop-filter:[^;]*url\(#paseo-vibrancy-solid-backdrop\)\s*!important/);
  });
}
