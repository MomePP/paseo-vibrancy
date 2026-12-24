import { test } from "node:test";
import assert from "node:assert/strict";

import {
  LOOK_MODES,
  PART_IDS,
  PLUGIN_IDS,
  PLUGIN_LOOK_DEFAULTS,
  PLUGIN_LOOKS,
  partAttribute,
  partId,
  partVariable,
  pluginAttribute,
} from "../shared/plugin-looks.ts";
import { VIBRANCY_DEFAULTS, parseVibrancy } from "../shared/vibrancy.ts";

test("defaults: tool calls and thoughts are flat, callouts stay stock, everything else is glass", () => {
  const flat = ["tools", "thoughts"];
  for (const part of PLUGIN_LOOKS["better-paseo"].parts) {
    assert.equal(PLUGIN_LOOK_DEFAULTS["better-paseo"].parts[part.key], flat.includes(part.key) ? "flat" : "glass", part.key);
  }
  for (const part of PLUGIN_LOOKS.genui.parts) {
    assert.equal(PLUGIN_LOOK_DEFAULTS.genui.parts[part.key], part.key === "callouts" ? "stock" : "glass", part.key);
  }
  assert.equal(PLUGIN_LOOK_DEFAULTS["better-paseo"].enabled, true);
  assert.equal(PLUGIN_LOOK_DEFAULTS.genui.enabled, true);
});

test("every part's default is one of its own modes, and stock is always offered", () => {
  for (const plugin of PLUGIN_IDS) {
    for (const part of PLUGIN_LOOKS[plugin].parts) {
      assert.ok((part.modes as readonly string[]).includes(part.default), `${plugin}/${part.key}`);
      assert.ok((part.modes as readonly string[]).includes("stock"), `${plugin}/${part.key}`);
      assert.ok(part.modes.every((mode) => LOOK_MODES.includes(mode)), `${plugin}/${part.key}`);
    }
  }
});

test("part ids are unique, 1-based, and survive a lookup by plugin and key", () => {
  assert.deepEqual(
    PART_IDS.map((part) => part.id),
    PART_IDS.map((_, index) => index + 1),
  );
  assert.equal(partId("better-paseo", "tools"), 1);
  assert.equal(partId("genui", "card"), PLUGIN_LOOKS["better-paseo"].parts.length + 1);
});

test("attribute and variable names follow the plugin and part keys", () => {
  assert.equal(pluginAttribute("better-paseo"), "data-pv-better-paseo");
  assert.equal(partAttribute("better-paseo", "tool-output"), "data-pv-better-paseo-tool-output");
  assert.equal(partVariable("genui", "app-blocks"), "--pv-genui-app-blocks");
});

test("parseVibrancy({}) carries the plugin defaults, as a fresh object each time", () => {
  const a = parseVibrancy({});
  assert.deepEqual(a.plugins, VIBRANCY_DEFAULTS.plugins);
  a.plugins.genui.parts.card = "borderless";
  assert.equal(parseVibrancy({}).plugins.genui.parts.card, "glass");
  assert.equal(PLUGIN_LOOK_DEFAULTS.genui.parts.card, "glass");
});

test("parseVibrancy falls back for a missing, malformed or non-object plugins value", () => {
  for (const plugins of [undefined, null, "nope", 7, []]) {
    assert.deepEqual(parseVibrancy({ plugins }).plugins, PLUGIN_LOOK_DEFAULTS, String(plugins));
  }
});

test("parseVibrancy keeps one plugin's choices when the other is malformed", () => {
  const plugins = parseVibrancy({
    plugins: { "better-paseo": "broken", genui: { enabled: false, parts: { card: "borderless" } } },
  }).plugins;
  assert.deepEqual(plugins["better-paseo"], PLUGIN_LOOK_DEFAULTS["better-paseo"]);
  assert.equal(plugins.genui.enabled, false);
  assert.equal(plugins.genui.parts.card, "borderless");
});

test("parseVibrancy falls back per part: an unknown mode, a mode the part lacks, or a missing key", () => {
  const { parts } = parseVibrancy({
    plugins: {
      "better-paseo": {
        enabled: true,
        parts: { tools: "glass", thoughts: "borderless", notices: "flat", "code-blocks": "stock", menus: 3 },
      },
    },
  }).plugins["better-paseo"];
  assert.equal(parts.tools, "glass");
  assert.equal(parts.thoughts, "flat", "borderless is not a mode for thoughts");
  assert.equal(parts.notices, "glass", "flat was a mode for notices before better-paseo 1.10");
  assert.equal(parts["code-blocks"], "stock");
  assert.equal(parts.menus, "glass");
  assert.equal(parts["tool-output"], "glass", "a missing part takes its default");
});

test("parseVibrancy ignores a part this version does not know and a non-boolean switch", () => {
  const look = parseVibrancy({
    plugins: { genui: { enabled: "no", parts: { gone: "glass", card: "stock" } } },
  }).plugins.genui;
  assert.equal(look.enabled, true);
  assert.equal(look.parts.card, "stock");
  assert.ok(!("gone" in look.parts));
});
