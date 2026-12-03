import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

import { partId } from "../shared/plugin-looks.ts";
import type { PluginPatchTables } from "../server/plugin-source.ts";
import { PLUGIN_PATCHES_GLOBAL, pluginSourcePrefix } from "../server/plugin-source.ts";
import { patchRenderer } from "../server/patch-renderer.ts";
import type { TermMetrics } from "../server/ghostty.ts";

const TERM: TermMetrics = {
  fontSize: 13.5,
  lineHeight: 1.1,
  padding: "0 0 0 10px",
  cursorStyle: "bar",
  fontFamily: null,
  fontWeight: 400,
  fontWeightBold: 600,
  ansi: "oxocarbon",
};

const HOOK_FIXTURE = readFileSync(join(import.meta.dirname, "fixtures", "paseo-0.19.0-beta.1-run-plugin-client-bundle.js"), "utf8");

test("the plugin bundle hook rewrites Paseo 0.19.0-beta.1's own runPluginClientBundle to pass the source through the transform first", () => {
  const { src, notes } = patchRenderer(HOOK_FIXTURE, TERM);
  assert.ok(notes.includes("ok      plugin bundle hook (1x)"), notes.join("\n"));
  assert.ok(
    src.includes("runPluginClientBundle=function(e,s,p,b=()=>{}){s=__paseoPluginSource(e.pluginId,s);const y=e.pluginId,"),
    "the source is rebound before anything reads it",
  );
  assert.ok(src.startsWith("var __paseoPluginParts="), "the functions the hook calls come first, ahead of the bundle");
  assert.equal(src.split("__paseoPluginSource(e.pluginId,s)").length - 1, 1);
});

test("a Paseo without runPluginClientBundle gets no hook and no prefix, and the build notes it absent", () => {
  const { src, notes } = patchRenderer("allowTransparency:!1", TERM);
  assert.ok(notes.includes("absent  plugin bundle hook: not in this Paseo"), notes.join("\n"));
  assert.ok(!src.includes("__paseoPlugin"));
});

type Engine = {
  source: (plugin: string, src: unknown) => unknown;
  statuses: () => Record<string, Record<string, string>>;
  call: (name: string, ...args: unknown[]) => unknown;
};

/** Runs the real prefix text in a fresh context whose `<html>` carries `attributes`. */
function loadEngine(tables: PluginPatchTables, attributes: Record<string, string> = {}): Engine {
  const context = vm.createContext({
    document: { documentElement: { getAttribute: (name: string) => attributes[name] ?? null } },
  });
  vm.runInContext(pluginSourcePrefix(tables), context);
  const call = (name: string, ...args: unknown[]): unknown => {
    context.__args = args;
    return vm.runInContext(`${name}(...__args)`, context);
  };
  return {
    source: (plugin, src) => call("__paseoPluginSource", plugin, src),
    statuses: () => JSON.parse(vm.runInContext(`JSON.stringify(globalThis.${PLUGIN_PATCHES_GLOBAL})`, context) as string),
    call,
  };
}

const NO_PATCHES: PluginPatchTables = { "better-paseo": [], genui: [] };

function tables(patches: Partial<PluginPatchTables>): PluginPatchTables {
  return { ...NO_PATCHES, ...patches };
}

const TOOLS = partId("better-paseo", "tools");

test("an entry that matches the expected number of times is applied and its part reads applied", () => {
  const engine = loadEngine(
    tables({
      "better-paseo": [{ parts: ["tools"], label: "card", pattern: /card:!0(?=,x)/g, replacement: `card:__paseoPluginCard(${TOOLS})`, expect: 2 }],
    }),
  );
  assert.equal(engine.source("better-paseo", "a{card:!0,x}b{card:!0,x}"), `a{card:__paseoPluginCard(${TOOLS}),x}b{card:__paseoPluginCard(${TOOLS}),x}`);
  assert.equal(engine.statuses()["better-paseo"]!.tools, "applied");
});

test("a pattern given without the global flag still replaces every match", () => {
  const engine = loadEngine(tables({ genui: [{ parts: ["card"], label: "x", pattern: /a/, replacement: "b", expect: 3 }] }));
  assert.equal(engine.source("genui", "aaa"), "bbb");
});

test("an entry that finds nothing, or the wrong number of matches, is skipped and its part is missed; the others still apply", () => {
  const engine = loadEngine(
    tables({
      genui: [
        { parts: ["card"], label: "good", pattern: /one/g, replacement: "ONE", expect: 1 },
        { parts: ["panels"], label: "absent", pattern: /two/g, replacement: "TWO", expect: 1 },
        { parts: ["code"], label: "too many", pattern: /three/g, replacement: "THREE", expect: 1 },
        { parts: ["tables"], label: "too few", pattern: /four/g, replacement: "FOUR", expect: 2 },
      ],
    }),
  );
  assert.equal(engine.source("genui", "one three three four"), "ONE three three four");
  assert.deepEqual(engine.statuses().genui, {
    card: "applied",
    panels: "missed",
    code: "missed",
    tables: "missed",
    inputs: "missed",
    badges: "missed",
    "app-blocks": "missed",
    queue: "missed",
    callouts: "missed",
  });
});

test("a part with several entries is applied only when all are, partial when some are", () => {
  const engine = loadEngine(
    tables({
      genui: [
        { parts: ["inputs"], label: "a", pattern: /a/g, replacement: "A", expect: 1 },
        { parts: ["inputs", "badges"], label: "b", pattern: /b/g, replacement: "B", expect: 1 },
        { parts: ["badges"], label: "c", pattern: /nothing/g, replacement: "C", expect: 1 },
        { parts: ["queue"], label: "d", pattern: /d/g, replacement: "D", expect: 1 },
      ],
    }),
  );
  assert.equal(engine.source("genui", "abd"), "ABD");
  const statuses = engine.statuses().genui!;
  assert.equal(statuses.inputs, "applied");
  assert.equal(statuses.badges, "partial");
  assert.equal(statuses.queue, "applied");
});

test("a later entry sees the text the earlier ones produced", () => {
  const engine = loadEngine(
    tables({
      genui: [
        { parts: ["card"], label: "first", pattern: /x/g, replacement: "y", expect: 1 },
        { parts: ["panels"], label: "second", pattern: /y/g, replacement: "z", expect: 1 },
      ],
    }),
  );
  assert.equal(engine.source("genui", "x"), "z");
});

test("a throw while transforming returns the original source untouched and marks every part missed", () => {
  const engine = loadEngine(
    tables({ genui: [{ parts: ["card"], label: "a", pattern: /a/g, replacement: "b", expect: 1 }] }),
  );
  const hostile = { match: () => { throw new Error("boom"); } };
  assert.equal(engine.source("genui", hostile), hostile);
  const statuses = engine.statuses().genui!;
  assert.ok(Object.values(statuses).every((status) => status === "missed"), JSON.stringify(statuses));
  assert.equal(statuses.card, "missed");
});

test("a plugin switched off at load is not transformed and every part reads skipped", () => {
  const engine = loadEngine(
    tables({ genui: [{ parts: ["card"], label: "a", pattern: /a/g, replacement: "b", expect: 1 }] }),
    { "data-pv-genui": "off" },
  );
  assert.equal(engine.source("genui", "a"), "a");
  assert.ok(Object.values(engine.statuses().genui!).every((status) => status === "skipped"));
});

test("a plugin this table does not patch passes through and leaves no record", () => {
  const engine = loadEngine(NO_PATCHES);
  assert.equal(engine.source("someone-else", "a"), "a");
  assert.deepEqual(engine.statuses(), {});
});

test("the part's mode is the page attribute, its default before pv.js has set one, and stock while the plugin is off", () => {
  const unset = loadEngine(NO_PATCHES);
  assert.equal(unset.call("__paseoPluginMode", partId("better-paseo", "tools")), "flat");
  assert.equal(unset.call("__paseoPluginMode", partId("genui", "card")), "glass");
  const set = loadEngine(NO_PATCHES, { "data-pv-better-paseo-tools": "glass", "data-pv-genui-card": "borderless", "data-pv-genui-callouts": "bogus" });
  assert.equal(set.call("__paseoPluginMode", partId("better-paseo", "tools")), "glass");
  assert.equal(set.call("__paseoPluginMode", partId("genui", "card")), "borderless");
  assert.equal(set.call("__paseoPluginMode", partId("genui", "callouts")), "stock", "an unknown mode is the part's default");
  const off = loadEngine(NO_PATCHES, { "data-pv-better-paseo": "off", "data-pv-better-paseo-tools": "flat" });
  assert.equal(off.call("__paseoPluginMode", partId("better-paseo", "tools")), "stock");
});

test("a card is drawn with its part id, or not at all when the part is flat", () => {
  assert.equal(loadEngine(NO_PATCHES).call("__paseoPluginCard", TOOLS), false);
  assert.equal(loadEngine(NO_PATCHES, { "data-pv-better-paseo-tools": "glass" }).call("__paseoPluginCard", TOOLS), TOOLS);
  assert.equal(loadEngine(NO_PATCHES, { "data-pv-better-paseo-tools": "stock" }).call("__paseoPluginCard", TOOLS), TOOLS);
  assert.equal(
    loadEngine(NO_PATCHES, { "data-pv-better-paseo": "off" }).call("__paseoPluginCard", TOOLS),
    TOOLS,
    "off means the plugin's own card",
  );
});

test("a fill resolves through the part's variable with the original colour as its fallback, and an unknown id leaves the colour alone", () => {
  const engine = loadEngine(NO_PATCHES);
  assert.equal(engine.call("__paseoPluginFill", partId("genui", "code"), "rgb(1, 2, 3)"), "var(--pv-genui-code, rgb(1, 2, 3))");
  assert.equal(engine.call("__paseoPluginBorder", partId("genui", "card"), "#333"), "var(--pv-genui-card-border, #333)");
  assert.equal(engine.call("__paseoPluginFill", undefined, "#fff"), "#fff");
});

test("an app block's colour is mixed down to glass only while its part is glass", () => {
  const app = partId("genui", "app-blocks");
  assert.equal(loadEngine(NO_PATCHES).call("__paseoPluginApp", app, "#222"), "color-mix(in srgb, #222 35%, transparent)");
  assert.equal(loadEngine(NO_PATCHES, { "data-pv-genui-app-blocks": "stock" }).call("__paseoPluginApp", app, "#222"), "#222");
  assert.equal(loadEngine(NO_PATCHES, { "data-pv-genui": "off" }).call("__paseoPluginApp", app, "#222"), "#222");
});

test("a derived genui runtime swaps only the two surface fills, inherits the rest, and is the same object each time", () => {
  const engine = loadEngine(NO_PATCHES);
  const runtime = { compact: true, theme: { name: "dark", colors: { surface1: "#111", surface2: "#222", border: "#333" } } };
  const code = partId("genui", "code");
  const derived = engine.call("__paseoPluginRuntime", code, runtime) as typeof runtime;
  assert.equal(derived.compact, true);
  assert.equal(derived.theme.name, "dark");
  assert.equal(derived.theme.colors.surface1, "var(--pv-genui-code, #111)");
  assert.equal(derived.theme.colors.surface2, "var(--pv-genui-code, #222)");
  assert.equal(derived.theme.colors.border, "#333");
  assert.equal(runtime.theme.colors.surface1, "#111", "the host's own theme is not touched");
  assert.equal(engine.call("__paseoPluginRuntime", code, runtime), derived);
  assert.notEqual(engine.call("__paseoPluginRuntime", partId("genui", "tables"), runtime), derived);
  assert.equal(engine.call("__paseoPluginRuntime", code, null), null);
});

test("a derived runtime works over a frozen host theme", () => {
  const engine = loadEngine(NO_PATCHES);
  const colors = Object.freeze({ surface1: "#111", surface2: "#222" });
  const runtime = Object.freeze({ theme: Object.freeze({ colors }) });
  const derived = engine.call("__paseoPluginRuntime", partId("genui", "code"), runtime) as { theme: { colors: typeof colors } };
  assert.equal(derived.theme.colors.surface2, "var(--pv-genui-code, #222)");
});
