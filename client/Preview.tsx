/**
 * The settings page's live preview: a sample Paseo window over a sample
 * wallpaper, drawn with DOM elements so CSS `backdrop-filter` can stand in for
 * the window material. Web only; VibrancyScreen mounts it in the two-column
 * layout alone.
 */

import type { CSSProperties, ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { SettingsCard, SettingsRow, SettingsSection } from "@getpaseo/plugin/client/ui";

import { LIGHT_THEME_COLOURS, PALETTE_COLOURS } from "../shared/ansi.ts";
import type { AnsiColour, AnsiColours } from "../shared/ansi.ts";
import type { HostPlatform } from "../shared/platform.ts";
import type { GhosttyTerminal, VibrancySettings } from "../shared/vibrancy.ts";

export type PreviewTab = "window" | "terminal";

const TABS: readonly { label: string; value: PreviewTab }[] = [
  { label: "Window", value: "window" },
  { label: "Terminal", value: "terminal" },
];

/** Hard-edged shapes under the glass, so the blur radius reads at a glance. */
const WALLPAPER = [
  "radial-gradient(circle at 16% 26%, #ff7eb6 0 12%, transparent 12.5%)",
  "radial-gradient(circle at 84% 20%, #33b1ff 0 16%, transparent 16.5%)",
  "radial-gradient(circle at 60% 90%, #42be65 0 18%, transparent 18.5%)",
  "radial-gradient(circle at 36% 72%, #be95ff 0 8%, transparent 8.5%)",
  "repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.16) 0 5px, transparent 5px 16px)",
  "linear-gradient(135deg, #3a2f7a, #1d4f7a 55%, #0e5f56)",
].join(", ");

const PROJECTS = ["paseo-vibrancy", "better-paseo", "paseo-oxocarbon", "gogo-firmware"];

type Run = { text: string; colour?: AnsiColour; bold?: true };

const TERMINAL_LINES: Run[][] = [
  [{ text: "~/code/paseo-vibrancy ", colour: "blue", bold: true }, { text: "main ", colour: "magenta" }, { text: "✓", colour: "green" }],
  [{ text: "$ ls" }],
  [{ text: "client  server  ", colour: "blue", bold: true }, { text: "README.md" }],
  [{ text: "$ git status --short" }],
  [{ text: " M ", colour: "yellow" }, { text: "client/Preview.tsx" }],
  [{ text: "?? ", colour: "red" }, { text: "notes.md" }],
  [{ text: "$ npm test" }],
  [{ text: "✔ pass 177  ", colour: "green" }, { text: "✖ fail 0  ", colour: "red" }, { text: "ℹ skip 9", colour: "cyan" }],
];

const SWATCH_ROWS: readonly (readonly AnsiColour[])[] = [
  ["red", "green", "yellow", "blue", "magenta", "cyan", "white"],
  ["brightRed", "brightGreen", "brightYellow", "brightBlue", "brightMagenta", "brightCyan", "brightWhite"],
];

/** Paseo's Code size isn't visible to plugins; this stands in when the terminal follows it. */
const CODE_SIZE_STAND_IN = 13;

/** Paseo's light themes draw dark text: a `#rrggbb` foreground darker than mid-grey. */
function isLightTheme(theme: PluginTheme): boolean {
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(theme.colors.foreground);
  if (!hex) return false;
  const [r, g, b] = hex.slice(1).map((pair) => parseInt(pair, 16));
  return 0.299 * r! + 0.587 * g! + 0.114 * b! < 128;
}

interface PreviewProps {
  theme: PluginTheme;
  settings: VibrancySettings;
  /** The Ghostty values in effect: empty unless the terminal follows Ghostty. */
  ghostty: GhosttyTerminal;
  platform: HostPlatform;
  runningVibrancyBuild: boolean;
  tab: PreviewTab;
  onTabChange(tab: PreviewTab): void;
}

export default function Preview({ theme, settings, ghostty, platform, runningVibrancyBuild, tab, onTabChange }: PreviewProps) {
  const systemMaterial = settings.material !== "none";
  const lightTheme = isLightTheme(theme);
  const hint =
    tab === "window"
      ? [
          runningVibrancyBuild ? "Paseo's windows take these changes as you make them." : "Build to apply them to Paseo's windows.",
          systemMaterial ? "The system draws the material; this blur approximates it." : null,
        ]
      : [
          "Terminal changes apply when Paseo is rebuilt.",
          settings.terminal.fontSize === null ? `Paseo's Code size is drawn at ${CODE_SIZE_STAND_IN} pt.` : null,
          lightTheme ? "Light themes keep Paseo's light terminal colours." : null,
        ];
  return (
    <SettingsSection title="Preview">
      <SettingsCard>
        <SettingsRow label={tab === "window" ? "Sample window" : "Sample terminal"} hint={hint.filter(Boolean).join(" ")}>
          <Segmented theme={theme} value={tab} onChange={onTabChange} />
        </SettingsRow>
        <View style={{ padding: 12 }}>
          <GlassWindow theme={theme} settings={settings} platform={platform} showSidebar={tab === "window"}>
            {tab === "window" ? (
              <ChatPane theme={theme} />
            ) : (
              <TerminalPane
                theme={theme}
                settings={settings}
                ghostty={ghostty}
                colours={lightTheme ? LIGHT_THEME_COLOURS : PALETTE_COLOURS[settings.terminal.ansi]}
              />
            )}
          </GlassWindow>
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

function Segmented({ theme, value, onChange }: { theme: PluginTheme; value: PreviewTab; onChange(tab: PreviewTab): void }) {
  return (
    <View
      role="tablist"
      style={{ flexDirection: "row", gap: 2, padding: 2, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border }}
    >
      {TABS.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            role="tab"
            aria-selected={selected}
            onPress={() => onChange(option.value)}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: selected ? theme.colors.surface2 : "transparent",
            }}
          >
            <Text style={{ fontSize: 13, color: selected ? theme.colors.foreground : theme.colors.foregroundMuted }}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function backdropFor(settings: VibrancySettings, platform: HostPlatform): string {
  if (settings.material === "none") {
    return platform === "win32" ? "none" : `blur(${settings.blurRadius}px)`;
  }
  return settings.material === "mica" ? "blur(60px) saturate(1.4)" : "blur(30px) saturate(1.6)";
}

const mix = (colour: string, percent: number) => `color-mix(in srgb, ${colour} ${percent}%, transparent)`;

function GlassWindow({
  theme,
  settings,
  platform,
  showSidebar,
  children,
}: {
  theme: PluginTheme;
  settings: VibrancySettings;
  platform: HostPlatform;
  showSidebar: boolean;
  children: ReactNode;
}) {
  const backdrop = backdropFor(settings, platform);
  // Matches pv.js: Windows has no blur without a material, so the wash is opaque.
  const tint = platform === "win32" && settings.material === "none" ? 1 : settings.tint;
  const hairline = mix(theme.colors.foreground, 10);
  return (
    <div style={{ position: "relative", height: 300, borderRadius: 10, overflow: "hidden", background: WALLPAPER }}>
      <div
        style={{
          position: "absolute",
          inset: 18,
          display: "flex",
          flexDirection: "column",
          borderRadius: 10,
          overflow: "hidden",
          border: `1px solid ${hairline}`,
          boxShadow: "0 12px 32px rgba(0, 0, 0, 0.35)",
          backdropFilter: backdrop,
          WebkitBackdropFilter: backdrop,
          background: mix(`var(--paseo-wash-base, ${theme.colors.surface1})`, Math.round(tint * 100)),
          color: theme.colors.foreground,
        }}
      >
        <div style={{ display: "flex", gap: 6, padding: "9px 10px" }}>
          {["#ff5f57", "#febc2e", "#28c840"].map((colour) => (
            <span key={colour} style={{ width: 9, height: 9, borderRadius: "50%", background: colour }} />
          ))}
        </div>
        <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
          {showSidebar && (
            <div style={{ width: "32%", padding: "2px 6px", borderRight: `1px solid ${hairline}`, fontSize: 11 }}>
              {PROJECTS.map((name, index) => (
                <div
                  key={name}
                  style={{
                    padding: "5px 6px",
                    borderRadius: 5,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    color: index === 0 ? theme.colors.foreground : theme.colors.foregroundMuted,
                    background: index === 0 ? mix(theme.colors.foreground, 9) : "transparent",
                  }}
                >
                  {name}
                </div>
              ))}
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0, background: settings.paneGlass ? "transparent" : theme.colors.surface1 }}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

function ChatPane({ theme }: { theme: PluginTheme }) {
  const line = (width: string): CSSProperties => ({
    height: 7,
    width,
    borderRadius: 4,
    background: mix(theme.colors.foreground, 22),
  });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, height: "100%", boxSizing: "border-box", padding: 12, fontSize: 11 }}>
      <div
        style={{
          alignSelf: "flex-end",
          maxWidth: "75%",
          padding: "6px 10px",
          borderRadius: 10,
          background: mix(theme.colors.foreground, 10),
        }}
      >
        Make the settings page show a live preview.
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={line("88%")} />
        <div style={line("72%")} />
        <div style={line("80%")} />
        <div style={line("46%")} />
      </div>
      <div
        style={{
          marginTop: "auto",
          padding: "8px 10px",
          borderRadius: 10,
          border: `1px solid ${mix(theme.colors.foreground, 12)}`,
          color: theme.colors.foregroundMuted,
        }}
      >
        Message the agent…
      </div>
    </div>
  );
}

function Cursor({ style, colour }: { style: VibrancySettings["terminal"]["cursorStyle"]; colour: string }) {
  const size: CSSProperties =
    style === "block" ? { width: "1ch", height: "1.15em" } : style === "bar" ? { width: 2, height: "1.15em" } : { width: "1ch", height: 2 };
  return <span style={{ display: "inline-block", verticalAlign: style === "underline" ? "baseline" : "text-bottom", background: colour, ...size }} />;
}

function TerminalPane({
  theme,
  settings,
  ghostty,
  colours,
}: {
  theme: PluginTheme;
  settings: VibrancySettings;
  ghostty: GhosttyTerminal;
  colours: AnsiColours;
}) {
  const look = { ...settings.terminal, ...ghostty };
  const fontSize = look.fontSize ?? CODE_SIZE_STAND_IN;
  return (
    <div
      style={{
        height: "100%",
        boxSizing: "border-box",
        overflow: "hidden",
        padding: `6px 8px 6px ${look.paddingLeft}px`,
        fontFamily: `${look.fontFamily ? `${look.fontFamily}, ` : ""}ui-monospace, SFMono-Regular, Menlo, monospace`,
        fontSize,
        // Roughly xterm's cell height, which depends on the font, before its line height multiplies it.
        lineHeight: 1.2 * look.lineHeight,
        fontWeight: look.fontWeight,
        whiteSpace: "pre",
        color: theme.colors.foreground,
      }}
    >
      {TERMINAL_LINES.map((runs, index) => (
        <div key={index}>
          {runs.map((run, runIndex) => (
            <span
              key={runIndex}
              style={{
                color: run.colour ? colours[run.colour] : undefined,
                fontWeight: run.bold ? look.fontWeightBold : undefined,
              }}
            >
              {run.text}
            </span>
          ))}
        </div>
      ))}
      <div>
        <span>$ </span>
        <Cursor style={look.cursorStyle} colour={theme.colors.foreground} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 10 }}>
        {SWATCH_ROWS.map((row, index) => (
          <div key={index} style={{ display: "flex", gap: 4 }}>
            {row.map((name) => (
              <span key={name} title={name} style={{ width: 14, height: 14, borderRadius: 3, background: colours[name] }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
