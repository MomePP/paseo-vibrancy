import { test } from "node:test";
import assert from "node:assert/strict";

import { PLUGIN_IDS, PLUGIN_LOOKS, partAttribute, partSpecs, partVariable, pluginAttribute } from "../shared/plugin-looks.ts";
import type { LookMode, PluginId } from "../shared/plugin-looks.ts";
import { FLOATING_GROUPS, FOLDED_PARTS, modeGate, pluginLooksCss } from "../server/plugin-looks-css.ts";

/** Whether a gate made of `:root`, `:not([a="v"])` and `[a="v"]` matches a page whose `<html>` has `attributes`. */
function gateMatches(gate: string, attributes: Record<string, string>): boolean {
  assert.ok(gate.startsWith(":root"), gate);
  const rest = gate.slice(":root".length);
  const checks = [...rest.matchAll(/(:not\()?\[([\w-]+)="([\w-]+)"\]\)?/g)];
  assert.equal(checks.map((m) => m[0]).join(""), rest, `only attribute checks follow :root in ${gate}`);
  return checks.every(([, negated, name, value]) => (attributes[name!] === value) !== (negated !== undefined));
}

function attributeStates(plugin: PluginId, key: string, modes: readonly LookMode[]): Array<{ label: string; attributes: Record<string, string>; effective: LookMode | null }> {
  const spec = partSpecs(plugin).find((part) => part.key === key)!;
  return [
    { label: "nothing set yet", attributes: {}, effective: spec.default },
    { label: "a value this part does not have", attributes: { [partAttribute(plugin, key)]: "sparkly" }, effective: spec.default },
    ...modes.map((mode) => ({ label: `${mode}`, attributes: { [partAttribute(plugin, key)]: mode, [pluginAttribute(plugin)]: "on" }, effective: mode })),
    ...modes.map((mode) => ({ label: `${mode} with the plugin off`, attributes: { [partAttribute(plugin, key)]: mode, [pluginAttribute(plugin)]: "off" }, effective: null })),
    { label: "the default with the plugin off", attributes: { [pluginAttribute(plugin)]: "off" }, effective: null },
  ];
}

for (const plugin of PLUGIN_IDS) {
  for (const part of partSpecs(plugin)) {
    test(`${plugin}/${part.key}: exactly the gate of the mode in force matches, from the first paint and with the plugin on or off`, () => {
      for (const { label, attributes, effective } of attributeStates(plugin, part.key, part.modes)) {
        const matching = part.modes.filter((mode) => gateMatches(modeGate(plugin, part.key, mode), attributes));
        assert.deepEqual(matching, effective === null ? [] : [effective], `${plugin}/${part.key}, ${label}`);
      }
    });
  }
}

test("the stylesheet defines a variable per fill or card part's glass, and a transparent fill and border for borderless", () => {
  const css = pluginLooksCss({ fill: "FILL", blur: "BLUR" });
  assert.match(css, /--pv-better-paseo-tools: var\(--paseo-frost-fill\);/);
  assert.match(css, /--pv-genui-panels: var\(--paseo-frost-fill\);/);
  assert.match(css, /--pv-genui-card: transparent;\s*--pv-genui-card-border: transparent;/);
  for (const plugin of PLUGIN_IDS) {
    for (const part of partSpecs(plugin)) {
      const defined = css.includes(`${partVariable(plugin, part.key)}: `);
      assert.equal(defined, part.kind !== "floating", `${plugin}/${part.key}`);
    }
  }
});

test("a part that is glass by default has its glass rule hold with no attribute at all; one that is not does not", () => {
  assert.ok(gateMatches(modeGate("genui", "code", "glass"), {}));
  assert.ok(!gateMatches(modeGate("better-paseo", "tools", "glass"), {}));
  assert.ok(!gateMatches(modeGate("genui", "callouts", "glass"), {}));
});

test("every floating part has a group of selectors, and no selector is in two groups", () => {
  const floating = PLUGIN_IDS.flatMap((plugin) => partSpecs(plugin).filter((part) => part.kind === "floating").map((part) => part.key));
  assert.deepEqual(Object.keys(FLOATING_GROUPS).sort(), floating.sort());
  const all = Object.values(FLOATING_GROUPS).flatMap((group) => [...group.selectors, ...(group.custom ?? []).map((rule) => rule.selector)]);
  assert.equal(new Set(all).size, all.length);
});

test("floating parts are all better-paseo's, and the genui parts are all in-flow", () => {
  assert.ok(PLUGIN_LOOKS.genui.parts.every((part) => part.kind === "fill"));
});

test("a folded part's fade rules hold in glass only, reach text folded inside that part's own card, and size the mask by the lines the clip shows", () => {
  const css = pluginLooksCss({ fill: "FILL", blur: "BLUR" });
  for (const { key, lines } of FOLDED_PARTS) {
    const spec = partSpecs("better-paseo").find((part) => part.key === key)!;
    assert.notEqual(spec.kind, "floating", key);
    assert.ok(spec.modes.includes("glass"), key);
    const gate = modeGate("better-paseo", key, "glass");
    const card = `[style*="var(${partVariable("better-paseo", key)},"]`;
    const rules = css.split("\n").filter((line) => line.includes(card));
    assert.equal(rules.length, 3, `${key}: a mask, the bands hidden, the button's hover`);
    for (const rule of rules) {
      assert.ok(rule.trim().startsWith(`${gate} ${card} `), rule);
    }
    assert.equal(gateMatches(gate, {}), spec.default === "glass", `${key}: from the first paint only when glass is the default`);
    assert.ok(!gateMatches(gate, { [partAttribute("better-paseo", key)]: "stock", [pluginAttribute("better-paseo")]: "on" }), `${key}: stock keeps the plugin's fade`);
    assert.ok(!gateMatches(gate, { [partAttribute("better-paseo", key)]: "glass", [pluginAttribute("better-paseo")]: "off" }), `${key}: the plugin off keeps its fade`);
    const clipShare = 100 - 100 / lines;
    assert.ok(css.includes(`${card} [data-testid$="-text"]:has(> [data-testid$="-measure"] + [data-testid$="-fade"]) {\n        mask-image: linear-gradient(to bottom, #000 ${clipShare}%, transparent);`), key);
  }
});

test("only the parts whose text better-paseo folds get fade rules", () => {
  const css = pluginLooksCss({ fill: "FILL", blur: "BLUR" });
  const folded = PLUGIN_LOOKS["better-paseo"].parts.map((part) => part.key).filter((key) => css.includes(`[style*="var(${partVariable("better-paseo", key)},"]`));
  assert.deepEqual(folded, ["thoughts", "code-blocks"]);
});
