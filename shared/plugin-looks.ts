import { z } from "zod";

export const LOOK_MODES = ["stock", "glass", "flat", "borderless"] as const;
export type LookMode = (typeof LOOK_MODES)[number];

export const PLUGIN_IDS = ["better-paseo", "genui"] as const;
export type PluginId = (typeof PLUGIN_IDS)[number];

export const PLUGIN_PATCH_STATUSES = ["applied", "partial", "missed", "skipped"] as const;
export type PluginPatchStatus = (typeof PLUGIN_PATCH_STATUSES)[number];

export const PLUGIN_PATCHES_GLOBAL = "__paseoPluginPatches";

/** `panel` is an in-flow surface the stylesheet restyles alone; `floating` is an overlay. Neither has a source patch. */
export type PartKind = "fill" | "card" | "panel" | "floating";

export function patchedInSource(kind: PartKind): boolean {
  return kind === "fill" || kind === "card";
}

type PartSpec = {
  readonly key: string;
  readonly label: string;
  readonly kind: PartKind;
  readonly modes: readonly [LookMode, ...LookMode[]];
  readonly default: LookMode;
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
      { key: "tasks-card", label: "Tasks card", kind: "panel", modes: ["stock", "glass", "borderless"], default: "glass", stockLabel: "Solid" },
      { key: "menus", label: "Menus and tooltips", kind: "floating", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "hover-cards", label: "Hover cards", kind: "floating", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "selection-bar", label: "Selection bar", kind: "floating", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "details-panel", label: "Details panel", kind: "floating", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "board-tips", label: "Tasks board tips", kind: "floating", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
      { key: "floating-buttons", label: "Buttons over content", kind: "floating", modes: SOLID_OR_GLASS, default: "glass", stockLabel: "Solid" },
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
  enabled: boolean;
  parts: { [K in PartKey<P>]: LookMode };
};

export type PluginLooks = { [P in PluginId]: PluginLook<P> };

export function partSpecs(plugin: PluginId): readonly PartSpec[] {
  return PLUGIN_LOOKS[plugin].parts;
}

export function pluginAttribute(plugin: PluginId): string {
  return `data-pv-${plugin}`;
}

export const DEVICE_ATTRIBUTE = "data-pv-device";

export function partAttribute(plugin: PluginId, key: string): string {
  return `data-pv-${plugin}-${key}`;
}

export function partVariable(plugin: PluginId, key: string): string {
  return `--pv-${plugin}-${key}`;
}

export const PART_IDS: readonly { readonly id: number; readonly plugin: PluginId; readonly key: string }[] = PLUGIN_IDS.flatMap(
  (plugin) => partSpecs(plugin).map((part) => ({ plugin, key: part.key })),
).map((part, index) => ({ ...part, id: index + 1 }));

export function partId(plugin: PluginId, key: string): number {
  const found = PART_IDS.find((part) => part.plugin === plugin && part.key === key);
  if (found === undefined) {
    throw new Error(`${plugin} has no part ${key}`);
  }
  return found.id;
}

function defaultLook<P extends PluginId>(plugin: P): PluginLook<P> {
  const parts = Object.fromEntries(partSpecs(plugin).map((part) => [part.key, part.default])) as PluginLook<P>["parts"];
  return { enabled: true, parts };
}

export const PLUGIN_LOOK_DEFAULTS: PluginLooks = {
  "better-paseo": defaultLook("better-paseo"),
  genui: defaultLook("genui"),
};

function pluginLookSchema<P extends PluginId>(plugin: P): z.ZodType<PluginLook<P>> {
  const shape = Object.fromEntries(partSpecs(plugin).map((part) => [part.key, z.enum(part.modes).catch(part.default)]));
  const schema = z
    .object({
      enabled: z.boolean().catch(true),
      parts: z.object(shape).catch(() => defaultLook(plugin).parts),
    })
    .catch(() => defaultLook(plugin));
  return schema as unknown as z.ZodType<PluginLook<P>>;
}

const pluginLooksShape = z.object({
  "better-paseo": pluginLookSchema("better-paseo"),
  genui: pluginLookSchema("genui"),
});

/** Each plugin schema falls back on its own defaults, so an empty object parses to every default. */
export const PluginLooksSchema = pluginLooksShape.catch(() => pluginLooksShape.parse({})) satisfies z.ZodType<PluginLooks>;

export function withPluginLook(
  plugins: PluginLooks,
  plugin: PluginId,
  change: { readonly enabled: boolean } | { readonly part: string; readonly mode: LookMode },
): PluginLooks {
  const look = plugins[plugin];
  const next = "part" in change ? { ...look, parts: { ...look.parts, [change.part]: change.mode } } : { ...look, enabled: change.enabled };
  return { ...plugins, [plugin]: next };
}
