import { z } from "zod";

/**
 * The parts of other plugins this plugin can restyle, one table for everything
 * that needs to know them: the settings schema, the attributes `pv.js` sets on
 * `<html>`, the stylesheet rules and source patches that read those attributes,
 * and the Vibrancy screen's rows.
 *
 * A part's mode is one word from `LOOK_MODES`. "stock" is always the plugin's
 * own look; each part says in `stockLabel` what that is.
 */
export const LOOK_MODES = ["stock", "glass", "flat", "borderless"] as const;
export type LookMode = (typeof LOOK_MODES)[number];

export const PLUGIN_IDS = ["better-paseo", "genui"] as const;
export type PluginId = (typeof PLUGIN_IDS)[number];

/** What the build's plugin transform records per part once a plugin's code has gone through it. */
export const PLUGIN_PATCH_STATUSES = ["applied", "partial", "missed", "skipped"] as const;
export type PluginPatchStatus = (typeof PLUGIN_PATCH_STATUSES)[number];

/** The page global holding `{ [plugin]: { [part]: PluginPatchStatus } }`; absent in a page whose build lacks the transform. */
export const PLUGIN_PATCHES_GLOBAL = "__paseoPluginPatches";

/**
 * - `fill`: an in-flow surface whose colour comes through a CSS variable the
 *   stylesheet defines (`--pv-<plugin>-<part>`); the plugin's source is patched
 *   to read it.
 * - `card`: like `fill`, and also the plugin draws the surface only when a
 *   prop says so (`flat` turns it off).
 * - `floating`: a surface already glass under stock Paseo's rules, found by
 *   selector; the stylesheet gates each group on its attribute.
 */
export type PartKind = "fill" | "card" | "floating";

type PartSpec = {
  /** Kebab case: it is also the settings key, the attribute name and the variable name. */
  readonly key: string;
  readonly label: string;
  readonly kind: PartKind;
  readonly modes: readonly [LookMode, ...LookMode[]];
  readonly default: LookMode;
  /** What "stock" is called on the screen, where "Stock" alone would be vague. */
  readonly stockLabel: string;
};

type PluginSpec = {
  readonly label: string;
  readonly parts: readonly PartSpec[];
};

const SOLID_OR_GLASS = ["stock", "glass"] as const;

export const PLUGIN_LOOKS = {
  "better-paseo": {
    label: "Better Paseo",
    parts: [
      { key: "tools", label: "Tool calls", kind: "card", modes: ["stock", "glass", "flat"], default: "flat", stockLabel: "Card" },
      { key: "thoughts", label: "Thoughts", kind: "card", modes: ["stock", "glass", "flat"], default: "flat", stockLabel: "Card" },
      { key: "notices", label: "Agent notices", kind: "card", modes: ["stock", "glass", "flat"], default: "flat", stockLabel: "Card" },
      { key: "tool-output", label: "Tool output", kind: "fill", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "code-blocks", label: "Code blocks", kind: "fill", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "codex-cards", label: "Codex cards", kind: "fill", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "work-summary", label: "Work summary", kind: "fill", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "user-message", label: "Your message", kind: "fill", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "menus", label: "Menus and tooltips", kind: "floating", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Stock" },
      { key: "hover-cards", label: "Hover cards", kind: "floating", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Stock" },
      { key: "selection-bar", label: "Selection bar", kind: "floating", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Stock" },
      { key: "details-panel", label: "Details panel", kind: "floating", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Stock" },
      { key: "board-tips", label: "Tasks board tips", kind: "floating", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Stock" },
      { key: "floating-buttons", label: "Buttons over content", kind: "floating", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Stock" },
    ],
  },
  genui: {
    label: "Generative UI",
    parts: [
      { key: "card", label: "Outer card", kind: "fill", modes: ["stock", "glass", "borderless"], default: "glass", stockLabel: "Solid" },
      { key: "panels", label: "Inner cards and panels", kind: "fill", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "code", label: "Code and logs", kind: "fill", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "tables", label: "Tables", kind: "fill", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "inputs", label: "Inputs and buttons", kind: "fill", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "badges", label: "Badges and chips", kind: "fill", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "app-blocks", label: "App blocks", kind: "fill", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "queue", label: "Queue pill", kind: "fill", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "callouts", label: "Callouts", kind: "fill", modes: SOLID_OR_GLASS, default: "stock", stockLabel: "Tinted" },
    ],
  },
} as const satisfies Record<PluginId, PluginSpec>;

export type PartKey<P extends PluginId> = (typeof PLUGIN_LOOKS)[P]["parts"][number]["key"];

export type PluginLook<P extends PluginId> = {
  /** The plugin's master switch: off leaves every part of it stock. */
  enabled: boolean;
  parts: { [K in PartKey<P>]: LookMode };
};

export type PluginLooks = { [P in PluginId]: PluginLook<P> };

export function partSpecs(plugin: PluginId): readonly PartSpec[] {
  return PLUGIN_LOOKS[plugin].parts;
}

/** Looks up a part by key; the typed `PartKey` makes a miss a compile error for every caller but a raw string. */
export function partSpec<P extends PluginId>(plugin: P, key: PartKey<P>): PartSpec {
  const spec = partSpecs(plugin).find((part) => part.key === key);
  if (spec === undefined) {
    throw new Error(`${plugin} has no part ${key}`);
  }
  return spec;
}

/** The attribute `pv.js` sets on `<html>`: `on`/`off` for a plugin, a mode for a part. */
export function pluginAttribute(plugin: PluginId): string {
  return `data-pv-${plugin}`;
}

/** `data-pv-device` on `<html>`: which device's `pv.js` set the attributes; `vibrancy.status` reports the same token for its host. */
export const DEVICE_ATTRIBUTE = "data-pv-device";

export function partAttribute(plugin: PluginId, key: string): string {
  return `data-pv-${plugin}-${key}`;
}

/** The CSS variable holding a `fill` or `card` part's surface colour. */
export function partVariable(plugin: PluginId, key: string): string {
  return `--pv-${plugin}-${key}`;
}

/** Every part across plugins in table order; its 1-based position is the id source patches pass around. */
export const PART_IDS: readonly { readonly id: number; readonly plugin: PluginId; readonly key: string }[] = PLUGIN_IDS.flatMap(
  (plugin) => partSpecs(plugin).map((part) => ({ plugin, key: part.key })),
).map((part, index) => ({ ...part, id: index + 1 }));

/** The id of a part; entry tables wrap it with their own plugin's `PartKey` so a typo is a compile error there. */
export function partId(plugin: PluginId, key: string): number {
  const found = PART_IDS.find((part) => part.plugin === plugin && part.key === key);
  if (found === undefined) {
    throw new Error(`${plugin} has no part ${key}`);
  }
  return found.id;
}

function defaultLook<P extends PluginId>(plugin: P): PluginLook<P> {
  // The table is the only source of both the keys and the values, so every key is present.
  const parts = Object.fromEntries(partSpecs(plugin).map((part) => [part.key, part.default])) as PluginLook<P>["parts"];
  return { enabled: true, parts };
}

export const PLUGIN_LOOK_DEFAULTS: PluginLooks = {
  "better-paseo": defaultLook("better-paseo"),
  genui: defaultLook("genui"),
};

/** Each field falls back on its own, so a hand-edited file or a part this version has dropped never loses the rest. */
function pluginLookSchema<P extends PluginId>(plugin: P): z.ZodType<PluginLook<P>> {
  const shape = Object.fromEntries(partSpecs(plugin).map((part) => [part.key, z.enum(part.modes).catch(part.default)]));
  const schema = z
    .object({
      enabled: z.boolean().catch(true),
      parts: z.object(shape).catch(() => defaultLook(plugin).parts),
    })
    .catch(() => defaultLook(plugin));
  // `shape` has exactly the table's keys, each parsed to a mode its part allows.
  return schema as unknown as z.ZodType<PluginLook<P>>;
}

export const PluginLooksSchema = z
  .object({
    "better-paseo": pluginLookSchema("better-paseo"),
    genui: pluginLookSchema("genui"),
  })
  .catch(() => structuredClone(PLUGIN_LOOK_DEFAULTS)) satisfies z.ZodType<PluginLooks>;

/** `plugins` with one plugin's switch or one of its parts' modes changed. */
export function withPluginLook(
  plugins: PluginLooks,
  plugin: PluginId,
  change: { readonly enabled: boolean } | { readonly part: string; readonly mode: LookMode },
): PluginLooks {
  const look = plugins[plugin];
  const next = "part" in change ? { ...look, parts: { ...look.parts, [change.part]: change.mode } } : { ...look, enabled: change.enabled };
  return { ...plugins, [plugin]: next };
}
