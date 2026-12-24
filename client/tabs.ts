import { PLUGIN_LOOKS } from "../shared/plugin-looks.ts";
import type { PluginId } from "../shared/plugin-looks.ts";

export type PageTab = "appearance" | "terminal" | "general" | "build" | PluginId;

/** Paseo draws one native tab per settings screen, in registration order. */
export const BASE_TABS = [
  { id: "appearance", title: "Appearance", icon: "Palette" },
  { id: "terminal", title: "Terminal", icon: "SquareTerminal" },
  { id: "general", title: "General", icon: "Settings2" },
  { id: "build", title: "Build", icon: "Hammer" },
] as const satisfies readonly { id: PageTab; title: string; icon: string }[];

export const PLUGIN_TAB_ICONS: Readonly<Record<PluginId, string>> = {
  "better-paseo": "Puzzle",
  genui: "LayoutTemplate",
};

export const pluginTabTitle = (plugin: PluginId): string => PLUGIN_LOOKS[plugin].label;
