import { PLUGIN_IDS, partAttribute, partSpecs, partVariable, pluginAttribute } from "../shared/plugin-looks.ts";
import type { LookMode, PartKey, PluginId } from "../shared/plugin-looks.ts";

/**
 * The stylesheet half of the plugin looks. Every rule is gated on the attributes
 * `pv.js` sets on `<html>` (see `shared/plugin-looks.ts`), written so a part's
 * default look holds before `pv.js` has set anything: the default mode's rule matches
 * "not any other mode", every other mode's rule matches its own attribute value, and a
 * plugin switched off matches none.
 */

type Overlay = { readonly fill: string; readonly blur: string };

type FloatingGroup = {
  /** Elements that take the overlay fill and the solid blurred backdrop. */
  readonly selectors: readonly string[];
  /** Rules with their own declarations, for surfaces that paint through a variable on a host element. */
  readonly custom?: readonly { readonly selector: string; readonly declarations: (overlay: Overlay) => string }[];
};

/**
 * The surfaces better-paseo floats over the chat, found by its own test ids (RN-web
 * renders `testID` as `data-testid`), accessible names, and the shape of the few that
 * have neither. Each belongs to exactly one part; a new one needs a hook here, and
 * upstream is the place to ask for a test id before reaching for structure.
 */
export const FLOATING_GROUPS: Readonly<Record<string, FloatingGroup>> = {
  menus: {
    selectors: [
      '[data-testid="menu-panel"]',
      '[data-testid="menu-submenu-panel"]',
      // the settings page's "Open files with" list and its translation language picker: a [popover] with no test id
      '[popover]:not([data-testid]) > div:has(> div > div > [role="radiogroup"])',
      '[popover]:not([data-testid]):has(> div > div > input)',
      // the table copy control's menu
      'div:has(> div > :is([aria-label="Copy as Markdown"], [aria-label="Copy as image"]))',
      // the name tooltip: the lone-text bubble in a top-layer [popover] (which Paseo itself never opens), or,
      // where nothing clips it, in the slot right after its button inside better-paseo's own root. In that
      // slot only the bubble's inline box-shadow (its tooltipLook) tells it from in-pane content of the same
      // shape, such as an opened system card's body
      '[popover]:not([data-testid]) > div:has(> div[dir="auto"]:only-child)',
      '[data-bcroot] :is([role="button"], [role="img"]) + div > div[style*="box-shadow"]:has(> div[dir="auto"]:only-child)',
    ],
  },
  "hover-cards": {
    selectors: ['[data-testid="hover-preview"]'],
    // the link and file hover card: a top-layer shadow-root card whose .card reads its fill from --bg on the
    // host (set inline from surface0). Its host is the card's box, so the blur goes on the host; 12px is the card's own radius
    custom: [
      {
        selector: "[data-bclinkcard]",
        declarations: ({ fill, blur }) => `--bg: ${fill} !important; backdrop-filter: ${blur} !important; border-radius: 12px !important;`,
      },
    ],
  },
  "selection-bar": {
    selectors: ['[data-testid="preview-line-selection-menu"]', '[aria-label="Copy selected block"]:not(:active)'],
    // the bar draws in a shadow root that reads its fill from a variable on the host; 12px is better-paseo's FLOAT.radius
    custom: [
      {
        selector: "[data-bcselectionbar]",
        declarations: ({ fill, blur }) => `--bc-bar-bg: ${fill} !important; backdrop-filter: ${blur} !important; border-radius: 12px !important;`,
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
    ],
  },
  "floating-buttons": {
    selectors: [
      '[data-testid="details-zoom-badge"]',
      '[data-testid="details-back-to-latest"]:not(:active)',
      '[data-testid="phone-scroll-bottom"]',
      '[data-testid="timeline-image-expand"]:not(:active)',
      // a sticky left gutter only while the preview is unwrapped; wrapped it paints nothing
      '[data-testid="preview-line-numbers"][style*="position: sticky"]',
    ],
  },
};

/**
 * better-paseo folds a long thought or rendered markdown fence under a fade that is one
 * line tall: six stacked bands of the card's own colour, and a "Show all" button that
 * takes the same colour for its hover. On a glass card that colour is opaque over a
 * translucent fill, so the fade reads as a dark stripe and the hover as a solid pill.
 * In glass the bands go and the clipped text itself fades out through a mask, `lines`
 * being the lines the clip shows (the fade is the last `1/lines` of it); the hover takes
 * the glass hover fill. The rules find the fold by the test ids `FoldedText` appends to
 * the id its caller gives, and the card by the variable its inline fill reads.
 */
export const FOLDED_PARTS: readonly { readonly key: PartKey<"better-paseo">; readonly lines: number }[] = [
  { key: "code-blocks", lines: 10 },
  { key: "thoughts", lines: 4 },
];

/** What a part's style rules need to find in the plugin's compiled code; `scripts/check-plugin-patches.mjs` and the tests look for each. */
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

function foldedTextRules({ key, lines }: (typeof FOLDED_PARTS)[number]): string[] {
  const within = `${modeGate("better-paseo", key, "glass")} [style*="var(${partVariable("better-paseo", key)},"]`;
  const fade = '[data-testid$="-measure"] + [data-testid$="-fade"]';
  return [
    `${within} [data-testid$="-text"]:has(> ${fade}) {\n  mask-image: linear-gradient(to bottom, #000 ${100 - 100 / lines}%, transparent);\n}`,
    `${within} [data-testid$="-text"] > ${fade} {\n  display: none;\n}`,
    `${within} [data-testid$="-text"] + div > [data-testid$="-more"]:is(:hover, :active) {\n  background-color: var(--paseo-glass-fill) !important;\n}`,
  ];
}

/** The selector prefix under which a part is in `mode`; the default mode is every value but the others. */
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

/**
 * `fill` is the overlay colour and `blur` the backdrop filter floating surfaces get;
 * the glass an in-flow surface gets is `--paseo-frost-fill`, defined with the others
 * in the floating-surfaces stylesheet.
 */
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
        const gate = modeGate(plugin, part.key, "glass");
        rules.push(
          `${gate} :is(\n  ${group.selectors.join(",\n  ")}\n) {\n  background-color: ${floating.fill} !important;\n  backdrop-filter: ${floating.blur} !important;\n  border-color: transparent !important;\n  -webkit-app-region: initial !important;\n}`,
        );
        for (const { selector, declarations } of group.custom ?? []) {
          rules.push(`${gate} ${selector} {\n  ${declarations(floating)}\n}`);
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
  return `
    <style id="paseo-vibrancy-plugin-looks">
      /* added by paseo-vibrancy: how better-paseo's and genui's parts look, per the
         attributes pv.js sets on <html> from the Vibrancy settings */
${rules.map((rule) => rule.replace(/^/gm, "      ")).join("\n")}
    </style>
`;
}
