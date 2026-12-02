import type { TerminalSettings } from "./vibrancy.ts";

/** The ANSI colours Paseo's terminal theme names, in its bundle's order; black and bright black come from the app theme. */
export const ANSI_COLOURS = [
  "red",
  "green",
  "yellow",
  "blue",
  "magenta",
  "cyan",
  "white",
  "brightRed",
  "brightGreen",
  "brightYellow",
  "brightBlue",
  "brightMagenta",
  "brightCyan",
  "brightWhite",
] as const;

export type AnsiColour = (typeof ANSI_COLOURS)[number];

export type AnsiColours = Readonly<Record<AnsiColour, string>>;

/** Stock Paseo's light terminal theme; no Terminal colours option changes it. */
export const LIGHT_THEME_COLOURS: AnsiColours = {
  red: "#dc2626",
  green: "#16a34a",
  yellow: "#ca8a04",
  blue: "#2563eb",
  magenta: "#9333ea",
  cyan: "#0891b2",
  white: "#ffffff",
  brightRed: "#ef4444",
  brightGreen: "#22c55e",
  brightYellow: "#f59e0b",
  brightBlue: "#3b82f6",
  brightMagenta: "#a855f7",
  brightCyan: "#06b6d4",
  brightWhite: "#fafafa",
};

export const PALETTE_COLOURS: Readonly<Record<TerminalSettings["ansi"], AnsiColours>> = {
  oxocarbon: {
    red: "#08bdba",
    green: "#33b1ff",
    yellow: "#ee5396",
    blue: "#42be65",
    magenta: "#be95ff",
    cyan: "#ee5396",
    white: "#f2f4f8",
    brightRed: "#3ddbd9",
    brightGreen: "#82cfff",
    brightYellow: "#ff7eb6",
    brightBlue: "#42be65",
    brightMagenta: "#be95ff",
    brightCyan: "#ff7eb6",
    brightWhite: "#ffffff",
  },
  paseo: {
    red: "#e07070",
    green: "#5dba80",
    yellow: "#d4a44a",
    blue: "#6a9de0",
    magenta: "#b07ad0",
    cyan: "#4aabb8",
    white: "#d4d4d8",
    brightRed: "#e89090",
    brightGreen: "#7ecf9a",
    brightYellow: "#e0be6e",
    brightBlue: "#8ab4e8",
    brightMagenta: "#c49ae0",
    brightCyan: "#6ec2cc",
    brightWhite: "#f0f0f2",
  },
};
