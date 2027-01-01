import { PLUGIN_IDS, partAttribute, partSpecs, partVariable, pluginAttribute } from "../shared/plugin-looks.ts";
import { POPUP_MARK, popupSeenRule } from "./popup-cut.ts";
import type { LookMode, PartKey, PluginId } from "../shared/plugin-looks.ts";

type Overlay = { readonly fill: string; readonly blur: string };

const BETTER_PASEO_FLOAT_RADIUS = "12px";

// This build clears `surface0`, which better-paseo fills its floating surfaces from, so a floating part that is not
// glass (and every one with the plugin's switch off) gets the window's base colour, opaque and unblurred.
const SOLID_FLOATING: Overlay = { fill: "var(--paseo-wash-base)", blur: "none" };

type FloatingGroup = {
  readonly selectors: readonly string[];
  readonly custom?: readonly { readonly selector: string; readonly declarations: (overlay: Overlay) => string; readonly glassOnly?: string }[];
};

export const FLOATING_GROUPS: Readonly<Record<string, FloatingGroup>> = {
  menus: {
    selectors: [
      '[data-testid="menu-panel"]',
      '[data-testid="menu-submenu-panel"]',
      '[popover]:not([data-testid]) > div:has(> div > div > [role="radiogroup"])',
      '[popover]:not([data-testid]):has(> div > div > input)',
      'div:has(> div > :is([aria-label="Copy as Markdown"], [aria-label="Copy as image"]))',
      // the name tooltip: the lone-text bubble in a top-layer [popover] (which Paseo itself never opens), or,
      // where nothing clips it, in the slot right after its button inside better-paseo's own root. In that
      // slot only the bubble's inline box-shadow (its tooltipLook) tells it from in-pane content of the same
      // shape, such as an opened system card's body
      '[popover]:not([data-testid]) > div:has(> div[dir="auto"]:only-child)',
      '[data-bcroot] :is([role="button"], [role="img"]) + div > div[style*="box-shadow"]:has(> div[dir="auto"]:only-child)',
      // the work card's hover tip: the same tooltip bubble, but its [popover] slot carries data-testid="hover-tip",
      // so the :not([data-testid]) selector above skips it
      '[data-testid="hover-tip"] > div',
    ],
  },
  "hover-cards": {
    selectors: ['[data-testid="hover-preview"]'],
    // the link and file hover card: a top-layer shadow-root card whose .card reads its fill from --bg on the
    // host (set inline from surface0). Its host is the card's box, so the blur goes on the host; 12px is the card's own radius
    custom: [
      {
        selector: "[data-bclinkcard]",
        declarations: ({ fill, blur }) =>
          `--bg: ${fill} !important; backdrop-filter: ${blur} !important; border-radius: ${BETTER_PASEO_FLOAT_RADIUS} !important;`,
        // the header's own opaque colour; nothing scrolls under it, unlike the selection bar's translation panel
        glassOnly: " --bc-preview-head-bg: transparent !important;",
      },
    ],
  },
  "selection-bar": {
    selectors: ['[data-testid="preview-line-selection-menu"]', '[aria-label="Copy selected block"]:not(:active)'],
    // the bar draws in a shadow root that reads its fill from a variable on the host
    custom: [
      {
        selector: "[data-bcselectionbar]",
        declarations: ({ fill, blur }) =>
          `--bc-bar-bg: ${fill} !important; backdrop-filter: ${blur} !important; border-radius: ${BETTER_PASEO_FLOAT_RADIUS} !important;`,
      },
    ],
  },
  "details-panel": {
    selectors: [
      '[data-testid="toolbar-details-frame"]',
      '[data-testid="details-drawer"]',
      '[data-testid="details-floating"]',
      '[data-testid="details-side"]',
      '[data-testid="work-step-sticky-fill"]',
    ],
  },
  "board-tips": {
    selectors: [
      '[data-testid="sidebar-floating"]',
      '[data-testid="board-tip"]',
      '[data-testid="task-card-hint"]',
      '[data-testid="task-card-context-details"]',
      '[data-testid="detail-context-tip"]',
      '[data-testid="detail-tokens-tip"]',
      '[data-testid="phone-board-notice"]',
      '[data-testid="board-release-notice"]',
      '[data-testid="sidebar-file-panel"]',
    ],
  },
  "floating-buttons": {
    selectors: [
      '[data-testid="details-zoom-badge"]',
      '[data-testid="details-back-to-latest"]:not(:active)',
      '[data-testid="phone-scroll-bottom"]',
      '[data-testid="timeline-image-expand"]:not(:active)',
      '[data-testid="preview-line-numbers"][style*="position: sticky"]',
    ],
  },
};

type PanelRule = { readonly modes: readonly LookMode[]; readonly selector: string; readonly declarations: string };

const TASKS_CARD = '[data-testid="sidebar-overview"]';
// Only the controls that carry an inline fill (pills at rest, a lane button while hovered or pressed): the status dots
// carry one too but have no `sidebar-overview-` test id.
const TASKS_CARD_CONTROL = `${TASKS_CARD} [data-testid^="sidebar-overview-"][style*="background-color"]`;
const TASKS_CARD_CONTROL_FILL = (percent: number): string =>
  `background-color: color-mix(in srgb, var(--colors-foreground) ${percent}%, transparent) !important;`;

// Stylesheet-only: better-paseo compiles the tasks chunk itself, so Paseo's plugin bundle hook (the source patches)
// never sees it.
export const PANEL_RULES: Readonly<Record<string, readonly PanelRule[]>> = {
  "tasks-card": [
    { modes: ["glass"], selector: TASKS_CARD, declarations: "background-color: var(--paseo-card-fill) !important;" },
    {
      modes: ["borderless"],
      selector: TASKS_CARD,
      declarations: "background-color: transparent !important;\n  border-color: transparent !important;\n  box-shadow: none !important;",
    },
    { modes: ["glass", "borderless"], selector: TASKS_CARD_CONTROL, declarations: TASKS_CARD_CONTROL_FILL(6) },
    { modes: ["glass", "borderless"], selector: `${TASKS_CARD_CONTROL}:hover`, declarations: TASKS_CARD_CONTROL_FILL(10) },
    { modes: ["glass", "borderless"], selector: `${TASKS_CARD_CONTROL}:active`, declarations: TASKS_CARD_CONTROL_FILL(14) },
  ],
};

export const FOLDED_PARTS: readonly { readonly key: PartKey<"better-paseo">; readonly clippedLines: number }[] = [
  { key: "code-blocks", clippedLines: 10 },
  { key: "thoughts", clippedLines: 4 },
];

export type StyleHook = {
  readonly parts: readonly PartKey<"better-paseo">[];
  readonly label: string;
  readonly pattern: RegExp;
};

const BETTER_PASEO_STYLE_HOOKS: readonly StyleHook[] = (["-text", "-measure", "-fade", "-more"] as const).map((suffix) => ({
  parts: FOLDED_PARTS.map(({ key }) => key),
  label: `folded text test id ${suffix}`,
  pattern: new RegExp(`\\$\\{[\\w$.]+\\}${suffix}`, "g"),
}));

export const STYLE_HOOKS: Readonly<Record<PluginId, readonly StyleHook[]>> = { "better-paseo": BETTER_PASEO_STYLE_HOOKS, genui: [] };

function foldedTextRules({ key, clippedLines }: (typeof FOLDED_PARTS)[number]): string[] {
  const lastLineStart = 100 - 100 / clippedLines;
  const within = `${modeGate("better-paseo", key, "glass")} [style*="var(${partVariable("better-paseo", key)},"]`;
  const fade = '[data-testid$="-measure"] + [data-testid$="-fade"]';
  return [
    `${within} [data-testid$="-text"]:has(> ${fade}) {\n  mask-image: linear-gradient(to bottom, #000 ${lastLineStart}%, transparent);\n}`,
    `${within} [data-testid$="-text"] > ${fade} {\n  display: none;\n}`,
    `${within} [data-testid$="-text"] + div > [data-testid$="-more"]:is(:hover, :active) {\n  background-color: var(--paseo-glass-fill) !important;\n}`,
  ];
}

// better-paseo paints a row's end-button fade with surface0, which this build clears. Only a fade whose inline fill is
// still rgba() is rewritten; a card's fade uses the card's opaque fill and is left alone.
function rowFadeRules(): string[] {
  const cleared = '[data-testid="row-action-fade"][style*="background-color: rgba("]';
  const panels = FLOATING_GROUPS["details-panel"]!.selectors.join(", ");
  return [
    `${cleared} {\n  background-color: var(--paseo-wash-base) !important;\n}`,
    `${modeGate("better-paseo", "details-panel", "glass")} :is(${panels}) ${cleared} {\n  background-color: color-mix(in srgb, var(--colors-surface2, #262626) 60%, var(--paseo-wash-base)) !important;\n}`,
  ];
}

// better-paseo paints the off knob with surface0, which this build clears, so the knob vanishes. Paseo's own switches mark
// their track with data-switch-track and are excluded.
const OFF_KNOB_RULE =
  '[role="switch"][aria-checked="false"] div:not([data-switch-track]) > div[style*="translateX"] {\n  background-color: var(--paseo-wash-base) !important;\n}';

export function modeGate(plugin: PluginId, key: string, mode: LookMode): string {
  const spec = partSpecs(plugin).find((part) => part.key === key);
  if (spec === undefined) {
    throw new Error(`${plugin} has no part ${key}`);
  }
  const attribute = partAttribute(plugin, key);
  const on = `:root:not([${pluginAttribute(plugin)}="off"])`;
  if (mode !== spec.default) {
    return `${on}[${attribute}="${mode}"]`;
  }
  return on + spec.modes.filter((other) => other !== mode).map((other) => `:not([${attribute}="${other}"])`).join("");
}

export function solidFloatingGates(plugin: PluginId, key: string): readonly string[] {
  return [modeGate(plugin, key, "stock"), `:root[${pluginAttribute(plugin)}="off"]`];
}

export function pluginLooksCss(floating: Overlay): string {
  const rules: string[] = [];
  for (const plugin of PLUGIN_IDS) {
    for (const part of partSpecs(plugin)) {
      const variable = partVariable(plugin, part.key);
      if (part.kind === "floating") {
        const group = FLOATING_GROUPS[part.key];
        if (group === undefined) {
          throw new Error(`${plugin}/${part.key} is a floating part with no group of selectors`);
        }
        const surfaces = `:is(\n  ${group.selectors.join(",\n  ")}\n)`;
        const gates: readonly { gate: string; overlay: Overlay; extra: string }[] = [
          {
            gate: modeGate(plugin, part.key, "glass"),
            overlay: floating,
            extra: `\n  border-color: transparent !important;\n  -webkit-app-region: initial !important;\n  ${POPUP_MARK}: 1;`,
          },
          { gate: `:is(${solidFloatingGates(plugin, part.key).join(", ")})`, overlay: SOLID_FLOATING, extra: "" },
        ];
        for (const { gate, overlay, extra } of gates) {
          rules.push(
            `${gate} ${surfaces} {\n  background-color: ${overlay.fill} !important;\n  backdrop-filter: ${overlay.blur} !important;${extra}\n}`,
          );
          for (const { selector, declarations, glassOnly = "" } of group.custom ?? []) {
            rules.push(`${gate} ${selector} {\n  ${declarations(overlay)}${overlay === floating ? `${glassOnly} ${POPUP_MARK}: 1;` : ""}\n}`);
          }
        }
        continue;
      }
      if (part.kind === "panel") {
        const panel = PANEL_RULES[part.key];
        if (panel === undefined) {
          throw new Error(`${plugin}/${part.key} is a panel part with no rules`);
        }
        for (const { modes, selector, declarations } of panel) {
          const gates = modes.map((mode) => modeGate(plugin, part.key, mode));
          const gate = gates.length === 1 ? gates[0] : `:is(${gates.join(", ")})`;
          rules.push(`${gate} ${selector} {\n  ${declarations}\n}`);
        }
        continue;
      }
      if (part.modes.includes("glass")) {
        rules.push(`${modeGate(plugin, part.key, "glass")} {\n  ${variable}: var(--paseo-frost-fill);\n}`);
      }
      if (part.modes.includes("borderless")) {
        rules.push(`${modeGate(plugin, part.key, "borderless")} {\n  ${variable}: transparent;\n  ${variable}-border: transparent;\n}`);
      }
    }
  }
  for (const folded of FOLDED_PARTS) {
    rules.push(...foldedTextRules(folded));
  }
  // better-paseo draws its menus in the page, not in a portal
  rules.push(...rowFadeRules(), OFF_KNOB_RULE, popupSeenRule(['[data-testid="menu-panel"]', '[data-testid="menu-submenu-panel"]']));
  return `
    <style id="paseo-vibrancy-plugin-looks">
      /* added by paseo-vibrancy: how better-paseo's and genui's parts look, per the
         attributes pv.js sets on <html> from the Vibrancy settings */
${rules.map((rule) => rule.replace(/^/gm, "      ")).join("\n")}
    </style>
`;
}
