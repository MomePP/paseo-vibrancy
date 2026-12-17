import { test } from "node:test";
import assert from "node:assert/strict";

import { PLUGIN_IDS, PLUGIN_LOOKS, partAttribute, partSpecs, partVariable, patchedInSource, pluginAttribute } from "../shared/plugin-looks.ts";
import type { LookMode, PluginId } from "../shared/plugin-looks.ts";
import { FLOATING_GROUPS, FOLDED_PARTS, PANEL_RULES, modeGate, pluginLooksCss, solidFloatingGates } from "../server/plugin-looks-css.ts";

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
      assert.equal(defined, patchedInSource(part.kind), `${plugin}/${part.key}`);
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

for (const part of partSpecs("better-paseo").filter((spec) => spec.kind === "floating")) {
  test(`better-paseo/${part.key}: glass or an opaque fill holds in every state, never both, and the opaque one has no blur`, () => {
    for (const { label, attributes } of attributeStates("better-paseo", part.key, part.modes)) {
      const glass = gateMatches(modeGate("better-paseo", part.key, "glass"), attributes);
      const solid = solidFloatingGates("better-paseo", part.key).some((gate) => gateMatches(gate, attributes));
      assert.notEqual(glass, solid, label);
    }
    const css = pluginLooksCss({ fill: "FILL", blur: "BLUR" });
    const solidRule = css.split("}").find((rule) => rule.includes(":is(:root:not(") && rule.includes(FLOATING_GROUPS[part.key]!.selectors[0]!));
    assert.ok(solidRule, part.key);
    assert.match(solidRule, /background-color: var\(--paseo-wash-base\) !important;\s*backdrop-filter: none !important;/);
  });
}

test("the shadow-root floating surfaces get the opaque base colour through their own variables when not glass", () => {
  const css = pluginLooksCss({ fill: "FILL", blur: "BLUR" });
  assert.match(css, /\[data-bclinkcard\] \{\s*--bg: var\(--paseo-wash-base\) !important;\s*backdrop-filter: none !important;/);
  assert.match(css, /\[data-bcselectionbar\] \{\s*--bc-bar-bg: var\(--paseo-wash-base\) !important;\s*backdrop-filter: none !important;/);
});

test("every panel part has a set of rules, and every set of rules belongs to a panel part", () => {
  const panels = PLUGIN_IDS.flatMap((plugin) => partSpecs(plugin).filter((part) => part.kind === "panel").map((part) => part.key));
  assert.deepEqual(Object.keys(PANEL_RULES).sort(), panels.sort());
});

const TASKS_CARD_RULES = PANEL_RULES["tasks-card"]!;
const TASKS_CARD_SELECTOR = '[data-testid="sidebar-overview"]';
const TASKS_CARD_CONTROLS = TASKS_CARD_RULES.filter(({ selector }) => selector !== TASKS_CARD_SELECTOR);

test("better-paseo/tasks-card: the card's fill follows glass or borderless, the controls' fills follow either, and none holds in stock or with the plugin off", () => {
  const [frost, transparent] = TASKS_CARD_RULES.filter(({ selector }) => selector === TASKS_CARD_SELECTOR);
  assert.match(frost!.declarations, /^background-color: var\(--paseo-frost-fill\) !important;$/);
  assert.match(transparent!.declarations, /background-color: transparent[^;]*;\s*border-color: transparent[^;]*;\s*box-shadow: none/);
  assert.equal(TASKS_CARD_CONTROLS.length, 3);
  for (const { label, attributes, effective } of attributeStates("better-paseo", "tasks-card", ["stock", "glass", "borderless"])) {
    const holds = (rule: { modes: readonly LookMode[] }): boolean =>
      rule.modes.some((mode) => gateMatches(modeGate("better-paseo", "tasks-card", mode), attributes));
    assert.equal(holds(frost!), effective === "glass", `frost fill, ${label}`);
    assert.equal(holds(transparent!), effective === "borderless", `transparent card, ${label}`);
    for (const control of TASKS_CARD_CONTROLS) {
      assert.equal(holds(control), effective === "glass" || effective === "borderless", `${control.selector}, ${label}`);
    }
  }
});

test("better-paseo/tasks-card: control fills reach only the overview's own controls, and the fill grows on hover and press", () => {
  const [rest, hover, press] = TASKS_CARD_CONTROLS;
  assert.equal(rest!.selector, `${TASKS_CARD_SELECTOR} [data-testid^="sidebar-overview-"][style*="background-color"]`);
  assert.equal(hover!.selector, `${rest!.selector}:hover`);
  assert.equal(press!.selector, `${rest!.selector}:active`);
  const percent = ({ declarations }: { declarations: string }): number => Number(/foreground\) (\d+)%/.exec(declarations)![1]);
  assert.ok(percent(rest!) < percent(hover!) && percent(hover!) < percent(press!));
});

test("the stylesheet gates a panel rule on every mode it names, and a single mode needs no :is", () => {
  const css = pluginLooksCss({ fill: "FILL", blur: "BLUR" });
  const lines = css.split("\n").filter((line) => line.includes("sidebar-overview"));
  assert.equal(lines.length, TASKS_CARD_RULES.length);
  assert.ok(lines.some((line) => line.trim().startsWith(`${modeGate("better-paseo", "tasks-card", "glass")} ${TASKS_CARD_SELECTOR} {`)));
  assert.ok(lines.some((line) => line.trim().startsWith(":is(") && line.includes(modeGate("better-paseo", "tasks-card", "borderless"))));
});

test("floating parts are all better-paseo's, and the genui parts are all in-flow", () => {
  assert.ok(PLUGIN_LOOKS.genui.parts.every((part) => part.kind === "fill"));
});

test("a folded part's fade rules hold in glass only, reach text folded inside that part's own card, and size the mask by the lines the clip shows", () => {
  const css = pluginLooksCss({ fill: "FILL", blur: "BLUR" });
  for (const { key, clippedLines } of FOLDED_PARTS) {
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
    const clipShare = 100 - 100 / clippedLines;
    assert.ok(css.includes(`${card} [data-testid$="-text"]:has(> [data-testid$="-measure"] + [data-testid$="-fade"]) {\n        mask-image: linear-gradient(to bottom, #000 ${clipShare}%, transparent);`), key);
  }
});

test("only the parts whose text better-paseo folds get fade rules", () => {
  const css = pluginLooksCss({ fill: "FILL", blur: "BLUR" });
  const folded = PLUGIN_LOOKS["better-paseo"].parts.map((part) => part.key).filter((key) => css.includes(`[style*="var(${partVariable("better-paseo", key)},"]`));
  assert.deepEqual(folded, ["thoughts", "code-blocks"]);
});
