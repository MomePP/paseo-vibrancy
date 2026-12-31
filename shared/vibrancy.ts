import { z } from "zod";

import { HOST_PLATFORM } from "./platform.ts";
import { PLUGIN_LOOK_DEFAULTS, PluginLooksSchema } from "./plugin-looks.ts";
import type { HostPlatform } from "./platform.ts";

/** `BrowserWindow.setVibrancy` values; "none" means the blur radius below applies instead. */
const VIBRANCY_MATERIALS = [
  "none",
  "sidebar",
  "hud",
  "under-window",
  "fullscreen-ui",
  "menu",
  "popover",
  "titlebar",
  "header",
  "sheet",
  "window",
  "content",
  "under-page",
  "selection",
  "tooltip",
] as const;

/** NSGlassEffectView's private `_variant`s in AppKit's order: the index is the variant number. */
export const LIQUID_GLASS = [
  ["glass-regular", "Regular"],
  ["glass-clear", "Clear"],
  ["glass-dock", "Dock"],
  ["glass-app-icons", "App Icons"],
  ["glass-widgets", "Widgets"],
  ["glass-text", "Text"],
  ["glass-av-player", "AV Player"],
  ["glass-facetime", "FaceTime"],
  ["glass-control-center", "Control Center"],
  ["glass-notification-center", "Notification Center"],
  ["glass-monogram", "Monogram"],
  ["glass-bubbles", "Bubbles"],
  ["glass-identity", "Identity"],
  ["glass-focus-border", "Focus Border"],
  ["glass-focus-platter", "Focus Platter"],
  ["glass-keyboard", "Keyboard"],
  ["glass-sidebar", "Sidebar"],
  ["glass-abutted-sidebar", "Abutted Sidebar"],
  ["glass-inspector", "Inspector"],
  ["glass-control", "Control"],
  ["glass-loupe", "Loupe"],
  ["glass-slider", "Slider"],
  ["glass-camera", "Camera"],
  ["glass-cartouche-popover", "Cartouche Popover"],
] as const;

export const GLASS_MATERIALS = LIQUID_GLASS.map(([id]) => id);

export const MAC_MATERIALS = [...VIBRANCY_MATERIALS, ...GLASS_MATERIALS];

/** `BrowserWindow.setBackgroundMaterial` values (Windows 11 22H2+). */
export const WINDOWS_MATERIALS = ["none", "acrylic", "mica", "tabbed"] as const;

export type Material = (typeof MAC_MATERIALS)[number] | (typeof WINDOWS_MATERIALS)[number];

/** Either OS's material: the client can run on another OS than the host whose settings it edits. */
const AnyMaterialSchema = z.union([z.enum(MAC_MATERIALS), z.enum(WINDOWS_MATERIALS)]);

export function materialsFor(platform: HostPlatform): readonly Material[] {
  return platform === "win32" ? WINDOWS_MATERIALS : MAC_MATERIALS;
}

/** Windows has no blur radius, so its default is the blurring material; on macOS "none" plus the radius blurs. */
function defaultMaterial(platform: HostPlatform): Material {
  return platform === "win32" ? "acrylic" : "none";
}

/** Electron's `nativeTheme.themeSource`: "system" follows the OS; light or dark holds whatever the OS is set to. */
export const APP_APPEARANCES = ["system", "light", "dark"] as const;

export type AppAppearance = (typeof APP_APPEARANCES)[number];

/** What sits behind the main panel's title and tabs, and the Explorer's tabs and toolbars. "card" also covers the sidebar's footer, Commits and the diff. */
export const TOP_BARS = ["fade", "card", "none"] as const;

export type TopBar = (typeof TOP_BARS)[number];

/** On `<html>`: the chosen top bar, which the build's stylesheet reads. */
export const TOP_BAR_ATTRIBUTE = "data-pv-top-bar";

/** On `<html>`: "page" while Paseo draws the window's buttons itself, which is on Windows outside full screen. */
export const WINDOW_BUTTONS_ATTRIBUTE = "data-pv-window-buttons";

/**
 * The space the "card" top bar keeps around its rows, in px. The top row, and
 * the window buttons level with it, drop by as much. It also nests the
 * corners: 16 for the window, 12 for the card, 6 for the tabs on it.
 */
export const TOP_BAR_CARD_GAP = 6;

/** What marks the edge between each sidebar and the main panel. "ends" is the line, faded out at its top and bottom. */
export const SIDEBAR_EDGES = ["line", "shade", "ends", "none"] as const;

export type SidebarEdge = (typeof SIDEBAR_EDGES)[number];

/** On `<html>`: the chosen sidebar edge, which the build's stylesheet reads. */
export const SIDEBAR_EDGE_ATTRIBUTE = "data-pv-sidebar-edge";

/** On `<html>`: "off" while the frosted parts of the page, such as the composer, have no blur. */
export const FROST_BLUR_ATTRIBUTE = "data-pv-frost-blur";

const CURSOR_STYLES = ["bar", "block", "underline"] as const;
const ANSI_PALETTES = ["oxocarbon", "paseo"] as const;

export const OPEN_FILES_IN_NEW_TAB_GLOBAL = "__paseoOpenFilesInNewTab";

export const TERMINAL_DEFAULTS = {
  followGhostty: true,
  fontSize: 13.5,
  lineHeight: 1.1,
  fontWeight: 400,
  fontWeightBold: 600,
  cursorStyle: "bar",
  paddingLeft: 10,
  ansi: "oxocarbon",
} as const;

export const VIBRANCY_DEFAULTS = {
  material: defaultMaterial(HOST_PLATFORM),
  blurRadius: 30,
  tint: 0.85,
  paneGlass: true,
  openFilesInNewTab: false,
  webHidChooser: true,
  appearance: "system",
  topBar: "fade",
  sidebarEdge: "line",
  frostBlur: true,
  terminal: TERMINAL_DEFAULTS,
  plugins: PLUGIN_LOOK_DEFAULTS,
} as const;

/** Clamps to `[min, max]`, then rounds to the nearest multiple of `step`. */
export function snap(value: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  const snapped = Math.round(clamped / step) * step;
  // Re-clamp (a step that doesn't divide the range could round past it) and
  // trim the float noise multiplication leaves behind (1.1500000000000001).
  return Math.round(Math.min(max, Math.max(min, snapped)) * 1000) / 1000;
}

const TerminalSettingsSchema = z.object({
  followGhostty: z.boolean().catch(TERMINAL_DEFAULTS.followGhostty),
  fontSize: z
    .number()
    .nullable()
    .catch(TERMINAL_DEFAULTS.fontSize)
    .transform((value) => (value === null ? null : snap(value, 8, 32, 0.5))),
  lineHeight: z
    .number()
    .catch(TERMINAL_DEFAULTS.lineHeight)
    .transform((value) => snap(value, 1, 2, 0.05)),
  fontWeight: z
    .number()
    .catch(TERMINAL_DEFAULTS.fontWeight)
    .transform((value) => snap(value, 100, 900, 100)),
  fontWeightBold: z
    .number()
    .catch(TERMINAL_DEFAULTS.fontWeightBold)
    .transform((value) => snap(value, 100, 900, 100)),
  cursorStyle: z.enum(CURSOR_STYLES).catch(TERMINAL_DEFAULTS.cursorStyle),
  paddingLeft: z
    .number()
    .catch(TERMINAL_DEFAULTS.paddingLeft)
    .transform((value) => snap(value, 0, 40, 1)),
  ansi: z.enum(ANSI_PALETTES).catch(TERMINAL_DEFAULTS.ansi),
});

export type TerminalSettings = z.infer<typeof TerminalSettingsSchema>;

/** The terminal settings a Ghostty config supplies; while `followGhostty` is on they win over the saved ones. */
export const GhosttyTerminalSchema = z
  .object({
    fontFamily: z.string(),
    fontWeight: z.number(),
    fontWeightBold: z.number(),
    lineHeight: z.number(),
    cursorStyle: z.enum(CURSOR_STYLES),
  })
  .partial();

export type GhosttyTerminal = z.infer<typeof GhosttyTerminalSchema>;

/** The settings schema for `platform`: a material from the other OS's list parses to this one's default. */
function vibrancySettingsSchema(platform: HostPlatform) {
  const materials = materialsFor(platform);
  return z.object({
    material: AnyMaterialSchema.refine((material) => materials.includes(material)).catch(defaultMaterial(platform)),
    blurRadius: z
      .number()
      .catch(VIBRANCY_DEFAULTS.blurRadius)
      .transform((value) => Math.min(60, Math.max(0, value))),
    tint: z
      .number()
      .catch(VIBRANCY_DEFAULTS.tint)
      .transform((value) => Math.min(1, Math.max(0, value))),
    paneGlass: z.boolean().catch(VIBRANCY_DEFAULTS.paneGlass),
    openFilesInNewTab: z.boolean().catch(VIBRANCY_DEFAULTS.openFilesInNewTab),
    webHidChooser: z.boolean().catch(VIBRANCY_DEFAULTS.webHidChooser),
    appearance: z.enum(APP_APPEARANCES).catch(VIBRANCY_DEFAULTS.appearance),
    topBar: z.enum(TOP_BARS).catch(VIBRANCY_DEFAULTS.topBar),
    sidebarEdge: z.enum(SIDEBAR_EDGES).catch(VIBRANCY_DEFAULTS.sidebarEdge),
    frostBlur: z.boolean().catch(VIBRANCY_DEFAULTS.frostBlur),
    // Missing or non-object `terminal` fails the object parse and lands on the
    // defaults; each field inside falls back on its own.
    terminal: TerminalSettingsSchema.catch({ ...TERMINAL_DEFAULTS }),
    plugins: PluginLooksSchema,
  });
}

/**
 * The settings as they cross the RPC boundary, where both ends parse them:
 * either OS's material passes, since the client may run on a different OS
 * than the host. The server narrows to its own list with `parseVibrancy`.
 */
export const VibrancySettingsSchema = vibrancySettingsSchema(HOST_PLATFORM).extend({ material: AnyMaterialSchema });

export type VibrancySettings = z.infer<typeof VibrancySettingsSchema>;

export function parseVibrancy(raw: unknown, platform: HostPlatform = HOST_PLATFORM): VibrancySettings {
  const input =
    raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result = vibrancySettingsSchema(platform).safeParse(input);
  if (result.success) {
    return result.data;
  }
  return { ...VIBRANCY_DEFAULTS, material: defaultMaterial(platform), terminal: { ...TERMINAL_DEFAULTS }, plugins: PluginLooksSchema.parse(undefined) };
}
