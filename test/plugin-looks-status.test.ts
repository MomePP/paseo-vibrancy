import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

import { pageIsOnHostDevice, partStatusHint, readPatchReport } from "../client/plugin-looks-status.ts";
import { PLUGIN_PATCHES_GLOBAL } from "../shared/plugin-looks.ts";
import { PLUGIN_PATCHES } from "../server/plugin-patches.ts";
import { pluginSourcePrefix } from "../server/plugin-source.ts";

const hint = (plugin: "better-paseo" | "genui", part: string, report: Parameters<typeof partStatusHint>[0]["report"], enabled = true) =>
  partStatusHint({ plugin, part, enabled, report });

test("a part that is a style rule has no status line, whatever the page loaded", () => {
  assert.equal(hint("better-paseo", "menus", null), null);
  assert.equal(hint("better-paseo", "menus", {}), null);
});

test("a page without the transform says to rebuild, and a transform that has not seen the plugin says it is not loaded", () => {
  assert.equal(hint("genui", "code", null), "Rebuild to apply");
  assert.equal(hint("genui", "code", { "better-paseo": { tools: "applied" } }), "Plugin not loaded");
  assert.equal(hint("genui", "code", { genui: {} }), "Rebuild to apply", "a plugin recorded by a build that did not know this part");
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
  assert.equal(hint("better-paseo", "tools", readPatchReport(page)), "Plugin not loaded");
});

test("the statuses show only on the device the host's token names", () => {
  const root = (device: string | null) => ({ getAttribute: (name: string) => (name === "data-pv-device" ? device : null) });
  assert.equal(pageIsOnHostDevice(root("abc123"), "abc123"), true);
  assert.equal(pageIsOnHostDevice(root("abc123"), "other"), false);
  assert.equal(pageIsOnHostDevice(root(null), "abc123"), false, "a page whose pv.js never ran");
  assert.equal(pageIsOnHostDevice(root("abc123"), ""), false, "a server that sends no token");
  assert.equal(pageIsOnHostDevice(null, "abc123"), false, "a client with no page");
});
