import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

import { pageRelation, partStatusHint, pluginNotLoaded, readPageLooks, readPatchReport } from "../client/plugin-looks-status.ts";
import { PLUGIN_PATCHES_GLOBAL } from "../shared/plugin-looks.ts";
import { PLUGIN_PATCHES } from "../server/plugin-patches.ts";
import { pluginSourcePrefix } from "../server/plugin-source.ts";

const hint = (
  plugin: "better-paseo" | "genui",
  part: string,
  report: Parameters<typeof partStatusHint>[0]["report"],
  enabled = true,
  page: Parameters<typeof partStatusHint>[0]["page"] = "host",
  rebuildNeeded = false,
) => partStatusHint({ plugin, part, enabled, report, page, rebuildNeeded });

test("a part that is a style rule has no status line, whatever the page loaded", () => {
  assert.equal(hint("better-paseo", "menus", null), null);
  assert.equal(hint("better-paseo", "menus", {}), null);
});

test("a host page with no report says the build's plugin hook missed, and a transform that has not seen the plugin says it is not loaded", () => {
  assert.match(hint("genui", "code", null)!, /^Not applied: this build's plugin hook missed/);
  assert.equal(hint("genui", "code", { "better-paseo": { tools: "applied" } }), null, "said once on the plugin's switch, not on every row");
  assert.equal(hint("genui", "code", { genui: {} }), "Rebuild to apply", "a plugin recorded by a build that did not know this part");
});

test("a plugin is not loaded only on a host page whose transform ran without seeing it", () => {
  const report = { genui: { card: "applied" } } as const;
  assert.equal(pluginNotLoaded({ plugin: "better-paseo", report, page: "host" }), true);
  assert.equal(pluginNotLoaded({ plugin: "genui", report, page: "host" }), false);
  assert.equal(pluginNotLoaded({ plugin: "better-paseo", report, page: "other" }), false);
  assert.equal(pluginNotLoaded({ plugin: "better-paseo", report, page: "unmarked" }), false);
  assert.equal(pluginNotLoaded({ plugin: "better-paseo", report: null, page: "host" }), false, "no report is a missed hook, not a missing plugin");
});

test("a page with no device token says to rebuild when the build is behind, and says nothing otherwise", () => {
  assert.equal(hint("genui", "code", null, true, "unmarked", true), "Rebuild to apply");
  assert.equal(hint("genui", "code", null, true, "unmarked", false), null);
  assert.equal(hint("better-paseo", "menus", null, true, "unmarked", true), null, "a style rule has no status");
});

test("another device's page says nothing about this host's patches", () => {
  assert.equal(hint("genui", "code", { genui: { code: "applied" } }, true, "other", true), null);
});

test("each recorded status reads as what it means for the row", () => {
  const report = { genui: { card: "applied", panels: "partial", code: "missed", tables: "skipped" } } as const;
  assert.equal(hint("genui", "card", report), "Applied");
  assert.match(hint("genui", "panels", report)!, /^Partly applied/);
  assert.match(hint("genui", "code", report)!, /^Not applied/);
  assert.equal(hint("genui", "tables", report), "Reload to apply");
});

test("with the plugin switched off, an applied or skipped part reads Off", () => {
  const report = { genui: { card: "applied", tables: "skipped" } } as const;
  assert.equal(hint("genui", "card", report, false), "Off");
  assert.equal(hint("genui", "tables", report, false), "Off");
});

test("readPatchReport accepts what the transform records and nothing else", () => {
  assert.deepEqual(readPatchReport({ [PLUGIN_PATCHES_GLOBAL]: { genui: { card: "applied" } } }), { genui: { card: "applied" } });
  assert.equal(readPatchReport({}), null);
  assert.equal(readPatchReport({ [PLUGIN_PATCHES_GLOBAL]: { genui: { card: "sparkly" } } }), null);
  assert.equal(readPatchReport({ [PLUGIN_PATCHES_GLOBAL]: "x" }), null);
  assert.equal(readPatchReport(undefined), null);
});

test("what the real transform records is what the screen reads", () => {
  const context = vm.createContext({ document: { documentElement: { getAttribute: () => null } } });
  vm.runInContext(pluginSourcePrefix(PLUGIN_PATCHES), context);
  context.__src = "nothing here matches";
  vm.runInContext('__paseoPluginSource("genui", __src)', context);
  const page = { [PLUGIN_PATCHES_GLOBAL]: JSON.parse(vm.runInContext(`JSON.stringify(globalThis.${PLUGIN_PATCHES_GLOBAL})`, context) as string) };
  assert.equal(hint("genui", "code", readPatchReport(page)), "Not applied: this version of the plugin has changed code the patch looks for");
  assert.equal(hint("better-paseo", "tools", readPatchReport(page)), null);
  assert.equal(pluginNotLoaded({ plugin: "better-paseo", report: readPatchReport(page), page: "host" }), true);
  assert.equal(pluginNotLoaded({ plugin: "genui", report: readPatchReport(page), page: "host" }), false);
});

test("a page relates to the host by the device token its pv.js stamped", () => {
  const root = (device: string | null) => ({ getAttribute: (name: string) => (name === "data-pv-device" ? device : null) });
  assert.equal(pageRelation(root("abc123"), "abc123"), "host");
  assert.equal(pageRelation(root("abc123"), "other"), "other");
  assert.equal(pageRelation(root(null), "abc123"), "unmarked", "a page whose pv.js never stamped it");
  assert.equal(pageRelation(root("abc123"), ""), "other", "a server that sends no token");
  assert.equal(pageRelation(root(null), ""), "unmarked", "a 0.7.2 build: no device file on the host, no token on the page");
  assert.equal(pageRelation(null, "abc123"), "other", "a client with no page");
});

test("Reload is offered only on the host's own page", () => {
  const page = (device: string | null) => ({
    document: { documentElement: { getAttribute: (name: string) => (name === "data-pv-device" ? device : null) } },
    location: { reload: () => undefined },
  });
  assert.notEqual(readPageLooks("abc123", page("abc123")).reload, null);
  assert.equal(readPageLooks("abc123", page("zzz")).reload, null);
  assert.equal(readPageLooks("abc123", page(null)).reload, null);
  assert.equal(readPageLooks("abc123", {}).reload, null);
});
