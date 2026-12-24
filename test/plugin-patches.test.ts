import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

import { PLUGIN_IDS, PLUGIN_PATCHES_GLOBAL, partId, partSpecs, patchedInSource } from "../shared/plugin-looks.ts";
import { GENUI_COMPONENT_PARTS, GENUI_STOCK_COMPONENTS, PLUGIN_PATCHES } from "../server/plugin-patches.ts";
import { STYLE_HOOKS } from "../server/plugin-looks-css.ts";
import { pluginSourcePrefix } from "../server/plugin-source.ts";

const fixture = (name: string) => readFileSync(join(import.meta.dirname, "fixtures", "plugins", name), "utf8");

const EXCERPTS = {
  "better-paseo": fixture("better-paseo-1.10.1.excerpts.js"),
  genui: fixture("genui-0.4.1.excerpts.js"),
};

function page(attributes: Record<string, string> = {}, globals: Record<string, unknown> = {}) {
  const context = vm.createContext({
    document: { documentElement: { getAttribute: (name: string) => attributes[name] ?? null } },
    ...globals,
  });
  vm.runInContext(pluginSourcePrefix(PLUGIN_PATCHES), context);
  const transform = (plugin: string, src: string): string => {
    context.__src = src;
    return vm.runInContext(`__paseoPluginSource(${JSON.stringify(plugin)}, __src)`, context) as string;
  };
  const statuses = (): Record<string, Record<string, string>> =>
    JSON.parse(vm.runInContext(`JSON.stringify(globalThis.${PLUGIN_PATCHES_GLOBAL})`, context) as string);
  const run = (code: string): unknown => vm.runInContext(code, context);
  return { transform, statuses, run };
}

for (const plugin of PLUGIN_IDS) {
  test(`${plugin}: every source patch applies to the excerpts cut from the compiled plugin, and every source-patched part reads applied`, () => {
    const { transform, statuses } = page();
    const patched = transform(plugin, EXCERPTS[plugin]);
    assert.notEqual(patched, EXCERPTS[plugin]);
    const result = statuses()[plugin]!;
    for (const part of partSpecs(plugin)) {
      assert.equal(result[part.key], patchedInSource(part.kind) ? "applied" : undefined, `${plugin}/${part.key}`);
    }
  });

  test(`${plugin}: every code shape the stylesheet's rules rely on is in the excerpts cut from the compiled plugin`, () => {
    for (const hook of STYLE_HOOKS[plugin]) {
      assert.ok((EXCERPTS[plugin].match(hook.pattern) ?? []).length > 0, hook.label);
    }
  });

  test(`${plugin}: a replacement has no quote, backtick or backslash, which a plugin that keeps its code in a string would not survive`, () => {
    for (const entry of PLUGIN_PATCHES[plugin]) {
      assert.doesNotMatch(entry.replacement, /["'`\\]/, entry.label);
    }
  });

  test(`${plugin}: only fill and card parts have a source patch, and each entry expects at least one match`, () => {
    const claimed = new Set<string>(PLUGIN_PATCHES[plugin].flatMap((entry) => entry.parts));
    for (const part of partSpecs(plugin)) {
      assert.equal(claimed.has(part.key), patchedInSource(part.kind), `${plugin}/${part.key}`);
    }
    assert.ok(PLUGIN_PATCHES[plugin].every((entry) => entry.expect >= 1));
  });
}

test("a plugin switched off at load is left as it was, so its look is the plugin's own", () => {
  const { transform, statuses } = page({ "data-pv-better-paseo": "off" });
  assert.equal(transform("better-paseo", EXCERPTS["better-paseo"]), EXCERPTS["better-paseo"]);
  assert.equal(statuses()["better-paseo"]!.tools, "skipped");
});

test("a plugin version whose code has changed shape is left alone where the shape is gone, and the part reads missed", () => {
  const { transform, statuses } = page();
  const changed = EXCERPTS["better-paseo"].replaceAll("surfaceCode", "surfaceFill").replaceAll("outputBg", "outputFill");
  const patched = transform("better-paseo", changed);
  assert.ok(patched.includes("timelineCard:__paseoPluginCard("), "entries whose anchors survive still apply");
  assert.equal(statuses()["better-paseo"]!["user-message"], "applied");
  assert.equal(statuses()["better-paseo"]!.tools, "partial");
  assert.equal(statuses()["better-paseo"]!["tool-output"], "missed", "all five of its anchors were on surfaceCode or outputBg");
});

const TOKENS = '{v2:{surfaceCode:"#123456"}}';

test("better-paseo: the card surface fills through its part's variable when given one, and is unchanged for any other caller", () => {
  const radii = EXCERPTS["better-paseo"].match(/\{return\{borderRadius:([\w$]+)\.block,backgroundColor:e\.v2\.surfaceCode\}\}/)![1]!;
  const { transform, run } = page({}, { [radii]: { block: 6 } });
  const patched = transform("better-paseo", EXCERPTS["better-paseo"]);
  const [definition, name] = patched.match(/function ([\w$]+)\(e,__paseoPluginSlot\)\{[^}]*\}\}/)!;
  run(definition);
  assert.deepEqual(JSON.parse(JSON.stringify(run(`${name}(${TOKENS}, ${partId("better-paseo", "tools")})`))), {
    borderRadius: 6,
    backgroundColor: "var(--pv-better-paseo-tools, #123456)",
  });
  assert.equal((run(`${name}(${TOKENS})`) as { backgroundColor: string }).backgroundColor, "#123456");
});

test("better-paseo: tool calls and thoughts are flat by default and cards once the part is stock or glass", () => {
  const code = (key: "tools" | "thoughts") => {
    const patched = page().transform("better-paseo", EXCERPTS["better-paseo"]);
    return patched.match(new RegExp(`timelineCard:__paseoPluginCard\\(${partId("better-paseo", key)}\\)`))![0].slice("timelineCard:".length);
  };
  for (const key of ["tools", "thoughts"] as const) {
    const id = partId("better-paseo", key);
    assert.equal(page({}).run(code(key).replace(/\(\d+\)/, `(${id})`)), false, `${key} flat by default`);
    for (const mode of ["stock", "glass"]) {
      assert.equal(page({ [`data-pv-better-paseo-${key}`]: mode }).run(code(key)), id, `${key} ${mode}`);
    }
    assert.equal(page({ [`data-pv-better-paseo-${key}`]: "flat", "data-pv-better-paseo": "off" }).run(code(key)), id, `${key} with better-paseo off`);
  }
});

test("better-paseo: a frame passes its card value on, so a flat frame draws nothing and a card draws its own part's fill", () => {
  const patched = page().transform("better-paseo", EXCERPTS["better-paseo"]);
  const [frame, card, surface, tokens] = patched.match(/([\w$]+)\?\{style:([\w$]+)\(([\w$]+),\1\)\}:\{\}/)!;
  const evaluate = new Function(card!, surface!, tokens!, `return ${frame}`) as (c: unknown, s: (t: { v2: { surfaceCode: string } }, part?: number) => string, t: unknown) => unknown;
  const fill = (t: { v2: { surfaceCode: string } }, part?: number) => `${t.v2.surfaceCode}/${part}`;
  assert.deepEqual(evaluate(false, fill, { v2: { surfaceCode: "#123456" } }), {});
  assert.deepEqual(evaluate(3, fill, { v2: { surfaceCode: "#123456" } }), { style: "#123456/3" });
});

test("better-paseo: a tool call's card flag is the card value itself, so its frame fills through the tools part, and a status row has no card", () => {
  const patched = page().transform("better-paseo", EXCERPTS["better-paseo"]);
  const [, statement, indicator, data, flag, card] = patched.match(/(([\w$]+)=!!([\w$]+)\.activity\?\.indicator,([\w$]+)=!\2&&([\w$]+)),/)!;
  const evaluate = new Function(data!, card!, `var ${indicator},${flag};${statement};return ${flag}`) as (d: unknown, c: unknown) => unknown;
  const tools = partId("better-paseo", "tools");
  assert.equal(evaluate({}, tools), tools);
  assert.equal(evaluate({ activity: { indicator: true } }, tools), false);
  assert.equal(evaluate({}, false), false, "flat");
});

test("better-paseo: an opened notice, the code cards and the decision card each fill through their own part", () => {
  const patched = page().transform("better-paseo", EXCERPTS["better-paseo"]);
  const slot = (site: RegExp) => Number(patched.match(site)![1]);
  assert.equal(slot(/dataBlock:\{[^{}]*__paseoPluginFill\((\d+),/), partId("better-paseo", "notices"));
  assert.equal(slot(/markdown-code-card[^)]*,(\d+)\)/), partId("better-paseo", "code-blocks"));
  assert.equal(slot(/html-code-card[^)]*,(\d+)\)/), partId("better-paseo", "code-blocks"));
  assert.equal(slot(/feishu-decision-card[^}]*__paseoPluginFill\((\d+),/), partId("better-paseo", "codex-cards"));
});

test("better-paseo: a flat tool call's output body reads the tool output part's fill, and the fade on a folded agent body is clear in glass only", () => {
  const patched = page().transform("better-paseo", EXCERPTS["better-paseo"]);
  const body = patched.match(/!\w+&&\{backgroundColor:__paseoPluginFill\((\d+),r\.row\.outputBg\)\}/)![0];
  const [fade, fadeVar] = patched.match(/([\w$]+)=__paseoPluginClear\(\d+,t\.row\.outputBg\)/)!;
  const id = partId("better-paseo", "tool-output");
  const evaluate = (attributes: Record<string, string>) => {
    const { run } = page(attributes);
    run('var r={row:{outputBg:"#1c1f1e"}},t=r,e=false');
    return { body: JSON.parse(JSON.stringify(run(`(${body.replace(/^!\w+&&/, "")})`))), fade: run(`var ${fadeVar};${fade};${fadeVar}`) };
  };
  assert.deepEqual(evaluate({}).body, { backgroundColor: "var(--pv-better-paseo-tool-output, #1c1f1e)" });
  assert.equal(evaluate({}).fade, "rgba(0, 0, 0, 0)", "glass is the default");
  assert.equal(evaluate({ "data-pv-better-paseo-tool-output": "stock" }).fade, "#1c1f1e");
  assert.equal(evaluate({ "data-pv-better-paseo-tool-output": "glass", "data-pv-better-paseo": "off" }).fade, "#1c1f1e");
  assert.ok(patched.includes(`__paseoPluginFill(${id},r.row.outputBg)`));
});

test("genui: a component that reads its theme from the runtime gets that part's variable for both surface colours", () => {
  const { transform, run } = page();
  const patched = transform("genui", EXCERPTS.genui);
  const header = patched.match(/function Code\(\{props\}\)\{const\{theme[^}]*\}=__paseoPluginRuntime\(\d+,useUiRuntime\(\)\)/)![0];
  const runtime = { theme: { colors: { surface1: "#111", surface2: "#222", border: "#333" } } };
  const context = vm.createContext({ useUiRuntime: () => runtime, __paseoPluginRuntime: undefined });
  void context;
  run(`var useUiRuntime=function(){return ${JSON.stringify(runtime)}}`);
  const result = run(`${header},colors=theme.colors;return [colors.surface1,colors.surface2,colors.border]}; Code({props:{}})`.replace("Code(", "Code(")) as string[];
  assert.deepEqual(Array.from(result), [
    `var(--pv-genui-code, #111)`,
    `var(--pv-genui-code, #222)`,
    "#333",
  ]);
});

test("genui: a chart's plot runtime gives its buttons the panels part's fill", () => {
  const { transform, run } = page();
  const plotRuntime = transform("genui", EXCERPTS.genui).match(/function usePlotRuntime\(\)\{[^}]*\}=__paseoPluginRuntime\(\d+,useUiRuntime\(\)\)/)![0];
  run('var useUiRuntime=function(){return {theme:{colors:{surface1:"#111",surface2:"#222"}}}}');
  assert.equal(run(`${plotRuntime};return theme.colors.surface1};usePlotRuntime()`), "var(--pv-genui-panels, #111)");
});

test("genui: the card's own fill is the outer part at depth 0 and the panels part below it, and only the outer one loses its border", () => {
  const { transform, run } = page();
  const patched = transform("genui", EXCERPTS.genui);
  const fill = patched.match(/backgroundColor:depth===0\?__paseoPluginFill\(\d+,theme\.colors\.surface1\):__paseoPluginFill\(\d+,theme\.colors\.surface2\)/)![0];
  const border = patched.match(/borderColor:depth===0\?__paseoPluginBorder\(\d+,theme\.colors\.border\):theme\.colors\.border/)![0];
  run(`var theme={colors:{surface1:"#111",surface2:"#222",border:"#333"}};var style=function(depth){return {${border},${fill}}}`);
  assert.deepEqual(JSON.parse(JSON.stringify(run("style(0)"))), {
    borderColor: "var(--pv-genui-card-border, #333)",
    backgroundColor: "var(--pv-genui-card, #111)",
  });
  assert.deepEqual(JSON.parse(JSON.stringify(run("style(1)"))), {
    borderColor: "#333",
    backgroundColor: "var(--pv-genui-panels, #222)",
  });
});

test("genui: an app block's own colours are mixed down in glass and untouched when stock", () => {
  const colours = (attributes: Record<string, string>) => {
    const { transform, run } = page(attributes);
    const patched = transform("genui", EXCERPTS.genui);
    const pair = patched.match(/`--card:\$\{__paseoPluginApp\(\d+,c\.surface1\)\}`,`--muted:\$\{__paseoPluginApp\(\d+,c\.surface2\)\}`/)![0];
    return run(`var c={surface1:"#111",surface2:"#222"};[${pair}]`) as string[];
  };
  assert.deepEqual(Array.from(colours({})), ["--card:color-mix(in srgb, #111 35%, transparent)", "--muted:color-mix(in srgb, #222 35%, transparent)"]);
  assert.deepEqual(Array.from(colours({ "data-pv-genui-app-blocks": "stock" })), ["--card:#111", "--muted:#222"]);
});

test("genui: a component that takes its theme as a parameter rebinds it before anything reads it", () => {
  const { transform, run } = page();
  const patched = transform("genui", EXCERPTS.genui);
  const header = patched.match(/function NodeView\(\{[^{}]*\btheme\b[^{}]*\}\)\{theme=__paseoPluginTheme\(\d+,theme\);/)![0];
  run(`${header}return theme.colors.surface2}`);
  const theme = { colors: { surface1: "#111", surface2: "#222" } };
  assert.equal(run(`NodeView({theme:${JSON.stringify(theme)}})`), "var(--pv-genui-panels, #222)");
});

test("genui: a theme parameter is rebound only when it is the plain shorthand, not an esbuild-renamed binding", () => {
  const { transform } = page();
  const renamed = "function NodeView({theme:theme2,node}){return theme2.colors.surface2}";
  assert.equal(transform("genui", renamed), renamed);
  const aliased = "function NodeView({node:theme,other}){return theme.colors.surface2}";
  assert.equal(transform("genui", aliased), aliased);
  const plain = transform("genui", "function NodeView({node,theme,other}){return theme.colors.surface2}");
  assert.match(plain, /^function NodeView\(\{node,theme,other\}\)\{theme=__paseoPluginTheme\(\d+,theme\);/);
  const only = transform("genui", "function NodeView({theme}){return theme.colors.surface2}");
  assert.match(only, /^function NodeView\(\{theme\}\)\{theme=__paseoPluginTheme\(/);
});

test("genui: every component the table maps is either in a part or stock on purpose, and none is both", () => {
  for (const name of GENUI_STOCK_COMPONENTS) {
    assert.ok(!GENUI_COMPONENT_PARTS.has(name), name);
  }
  assert.ok(GENUI_COMPONENT_PARTS.size > 80);
});
