/**
 * The settings page's live preview: a sample Paseo window over a sample
 * wallpaper, drawn with DOM elements so CSS `backdrop-filter` can stand in for
 * the window material. Web only; VibrancyScreen mounts it in the two-column
 * layout alone, showing the sample that matches the open tab.
 */

import type { CSSProperties, ReactNode } from "react";
import { View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { SettingsCard, SettingsRow, SettingsSection } from "@getpaseo/plugin/client/ui";

import { LIGHT_THEME_COLOURS, PALETTE_COLOURS } from "../shared/ansi.ts";
import type { AnsiColour, AnsiColours } from "../shared/ansi.ts";
import type { HostPlatform } from "../shared/platform.ts";
import { PLUGIN_LOOKS } from "../shared/plugin-looks.ts";
import type { LookMode, PluginId } from "../shared/plugin-looks.ts";
import type { GhosttyTerminal, SidebarEdge, TopBar, VibrancySettings } from "../shared/vibrancy.ts";

export type PreviewKind = "window" | "terminal" | PluginId;

const SAMPLE_LABELS: Readonly<Record<PreviewKind, string>> = {
  window: "Sample window",
  terminal: "Sample terminal",
  "better-paseo": "Sample chat",
  genui: "Sample genui card",
};

type PartLooks = { readonly enabled: boolean; readonly parts: Readonly<Record<string, LookMode>> };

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
  kind: PreviewKind;
  /** The better-paseo floating part the sample menu stands for: the one last changed. */
  floatingPart: string;
}

export default function Preview({ theme, settings, ghostty, platform, runningVibrancyBuild, kind, floatingPart }: PreviewProps) {
  const lightTheme = isLightTheme(theme);
  return (
    <SettingsSection title="Preview">
      <SettingsCard>
        <SettingsRow label={SAMPLE_LABELS[kind]} hint={previewHint(kind, settings, runningVibrancyBuild, lightTheme)} />
        <View style={{ padding: 12 }}>
          <GlassWindow theme={theme} settings={settings} platform={platform} showSidebar={kind === "window"} tall={kind !== "window" && kind !== "terminal"}>
            {kind === "window" ? (
              <ChatPane theme={theme} topBar={settings.topBar} />
            ) : kind === "terminal" ? (
              <TerminalPane
                theme={theme}
                settings={settings}
                ghostty={ghostty}
                colours={lightTheme ? LIGHT_THEME_COLOURS : PALETTE_COLOURS[settings.terminal.ansi]}
              />
            ) : kind === "better-paseo" ? (
              <BetterPaseoPane theme={theme} look={settings.plugins["better-paseo"]} floatingPart={floatingPart} />
            ) : (
              <GenuiPane theme={theme} look={settings.plugins.genui} />
            )}
          </GlassWindow>
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

function previewHint(kind: PreviewKind, settings: VibrancySettings, runningVibrancyBuild: boolean, lightTheme: boolean): string {
  const lines =
    kind === "window"
      ? [
          runningVibrancyBuild ? "Paseo's windows take these changes as you make them." : "Build to apply them to Paseo's windows.",
          settings.material !== "none" ? "The system draws the material; this blur approximates it." : null,
        ]
      : kind === "terminal"
        ? [
            "Terminal changes apply when Paseo is rebuilt.",
            settings.terminal.fontSize === null ? `Paseo's Code size is drawn at ${CODE_SIZE_STAND_IN} pt.` : null,
            lightTheme ? "Light themes keep Paseo's light terminal colours." : null,
          ]
        : [
            !settings.plugins[kind].enabled
              ? `Restyle is off, so every part draws as ${PLUGIN_LOOKS[kind].label} does${kind === "better-paseo" ? ", with its floating parts kept opaque" : ""}.`
              : kind === "better-paseo"
                ? "Most changes show in Paseo as you pick them; a Flat look, and Restyle after it was off as the plugin loaded, apply after Reload."
                : "Most changes show in Paseo as you pick them; Restyle after it was off as the plugin loaded applies after Reload.",
          ];
  return lines.filter(Boolean).join(" ");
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
  tall,
  children,
}: {
  theme: PluginTheme;
  settings: VibrancySettings;
  platform: HostPlatform;
  showSidebar: boolean;
  tall: boolean;
  children: ReactNode;
}) {
  const backdrop = backdropFor(settings, platform);
  // Matches pv.js: Windows has no blur without a material, so the wash is opaque.
  const tint = platform === "win32" && settings.material === "none" ? 1 : settings.tint;
  const hairline = mix(theme.colors.foreground, 10);
  return (
    <div style={{ position: "relative", height: tall ? 470 : 300, borderRadius: 10, overflow: "hidden", background: WALLPAPER }}>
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
            <div style={{ display: "flex", flexDirection: "column", width: "32%", padding: "2px 6px 6px", ...sidebarEdgeStyle(theme, settings.sidebarEdge), fontSize: 11 }}>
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
              <div style={{ marginTop: "auto", padding: 8, ...(settings.topBar === "card" ? cardSurface(theme) : null) }}>
                <div style={skeletonLine(theme, "60%")} />
              </div>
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

/** The mode a part draws in: its setting, or the plugin's own look while restyling is off. */
const modeOf = (look: PartLooks, key: string): LookMode => (look.enabled ? (look.parts[key] ?? "stock") : "stock");

/** What the build's CSS gives each mode: `--paseo-frost-fill` for glass, nothing for borderless. */
function fillFor(theme: PluginTheme, mode: LookMode, solid: string): string {
  return mode === "glass" ? mix(theme.colors.surface2, 35) : mode === "borderless" ? "transparent" : solid;
}

const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

const skeletonLine = (theme: PluginTheme, width: string): CSSProperties => ({
  height: 7,
  width,
  borderRadius: 4,
  background: mix(theme.colors.foreground, 22),
});

function TimelineRow({ theme, mode, icon, title, detail }: { theme: PluginTheme; mode: LookMode; icon: string; title: string; detail?: string }) {
  const flat = mode === "flat";
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: flat ? "1px 2px" : "5px 8px",
        borderRadius: 8,
        background: flat ? "transparent" : fillFor(theme, mode, theme.colors.surface2),
        whiteSpace: "nowrap",
        overflow: "hidden",
      }}
    >
      <span style={{ width: 12, textAlign: "center", color: theme.colors.foregroundMuted }}>{icon}</span>
      <span style={{ fontWeight: 500, color: flat ? theme.colors.foregroundMuted : theme.colors.foreground }}>{title}</span>
      {detail !== undefined && <span style={{ color: theme.colors.foregroundMuted, overflow: "hidden", textOverflow: "ellipsis" }}>{detail}</span>}
    </div>
  );
}

/** A floating surface over the chat: glass is the build's overlay fill and blur, anything else the opaque window wash. */
function FloatingSample({ theme, mode, label }: { theme: PluginTheme; mode: LookMode; label: string }) {
  const glass = mode === "glass";
  const backdrop = glass ? "blur(24px) saturate(1.4)" : "none";
  return (
    <div
      style={{
        position: "absolute",
        right: 14,
        top: 150,
        width: 150,
        padding: 4,
        borderRadius: 12,
        background: glass ? mix(theme.colors.surface2, 60) : `var(--paseo-wash-base, ${theme.colors.surface1})`,
        backdropFilter: backdrop,
        WebkitBackdropFilter: backdrop,
        border: `1px solid ${glass ? "transparent" : theme.colors.border}`,
        boxShadow: "0 8px 24px rgba(0, 0, 0, 0.35)",
      }}
    >
      <div style={{ padding: "3px 8px", fontSize: 10, color: theme.colors.foregroundMuted }}>{label}</div>
      {["Copy", "Quote", "Copy as Markdown"].map((item, index) => (
        <div
          key={item}
          style={{ padding: "4px 8px", borderRadius: 6, background: index === 0 ? mix(theme.colors.foreground, 9) : "transparent" }}
        >
          {item}
        </div>
      ))}
    </div>
  );
}

function BetterPaseoPane({ theme, look, floatingPart }: { theme: PluginTheme; look: PartLooks; floatingPart: string }) {
  const mode = (key: string) => modeOf(look, key);
  const block = (key: string, extra?: CSSProperties): CSSProperties => ({
    padding: "6px 8px",
    borderRadius: 8,
    background: fillFor(theme, mode(key), theme.colors.surface2),
    ...extra,
  });
  const floating = PLUGIN_LOOKS["better-paseo"].parts.find((part) => part.key === floatingPart)!;
  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        gap: 7,
        height: "100%",
        boxSizing: "border-box",
        overflow: "hidden",
        padding: 12,
        fontSize: 11,
      }}
    >
      <div style={block("user-message", { alignSelf: "flex-end", maxWidth: "75%", borderRadius: 10 })}>Fix the flaky upload test.</div>
      <TimelineRow theme={theme} mode={mode("thoughts")} icon="✳" title="Thought" detail="for 8s" />
      <TimelineRow theme={theme} mode={mode("tools")} icon="◇" title="Read" detail="test/upload.test.ts" />
      <TimelineRow theme={theme} mode={mode("tools")} icon="›" title="Bash" detail="npm test" />
      <div data-pmono="" style={block("tool-output", { fontFamily: MONO, color: theme.colors.foregroundMuted })}>
        ✔ pass 42  ✖ fail 0
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "2px 0" }}>
        <div style={skeletonLine(theme, "86%")} />
        <div style={skeletonLine(theme, "64%")} />
      </div>
      <div data-pmono="" style={block("code-blocks", { fontFamily: MONO })}>
        {"await upload(file, { retries: 3 });"}
      </div>
      <div style={block("codex-cards")}>
        <span style={{ fontWeight: 500 }}>Plan</span>
        <span style={{ color: theme.colors.foregroundMuted }}>  ·  3 steps</span>
      </div>
      <div style={block("notices", { color: theme.colors.foregroundMuted })}>ⓘ  Retrying: the model is busy</div>
      <div style={block("work-summary", { color: theme.colors.foregroundMuted })}>Worked for 2m 14s · 3 files changed</div>
      <FloatingSample theme={theme} mode={mode(floating.key)} label={floating.label} />
    </div>
  );
}

function GenuiPane({ theme, look }: { theme: PluginTheme; look: PartLooks }) {
  const mode = (key: string) => modeOf(look, key);
  const card = mode("card");
  const panel = (key: string, extra?: CSSProperties): CSSProperties => ({
    padding: "6px 8px",
    borderRadius: 8,
    border: `1px solid ${theme.colors.border}`,
    background: fillFor(theme, mode(key), theme.colors.surface2),
    ...extra,
  });
  const badge = (text: string, colour?: string) => (
    <span style={panel("badges", { padding: "1px 7px", borderRadius: 999, fontSize: 10, color: colour ?? theme.colors.foregroundMuted })}>{text}</span>
  );
  const metric = (label: string, value: string) => (
    <div style={panel("panels", { flex: 1 })}>
      <div style={{ fontSize: 10, color: theme.colors.foregroundMuted }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{value}</div>
    </div>
  );
  const tinted = mode("callouts") !== "glass";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%", boxSizing: "border-box", overflow: "hidden", padding: 12, fontSize: 11 }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          padding: 10,
          borderRadius: 12,
          border: `1px solid ${card === "borderless" ? "transparent" : theme.colors.border}`,
          background: fillFor(theme, card, theme.colors.surface1),
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Release 0.8.0</span>
          {badge("ready", theme.colors.statusSuccess)}
          {badge("macOS")}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {metric("Tests", "273")}
          {metric("Patches", "17")}
        </div>
        <div data-pmono="" style={panel("code", { fontFamily: MONO, color: theme.colors.foregroundMuted })}>
          <div>$ npm test</div>
          <div>✔ pass 273  ✖ fail 0</div>
        </div>
        <div style={panel("tables", { padding: 0, overflow: "hidden" })}>
          {[["Part", "Status"], ["Tool calls", "Applied"], ["Callouts", "Applied"]].map(([part, status], index) => (
            <div
              key={part}
              style={{
                display: "flex",
                padding: "4px 8px",
                borderTop: index === 0 ? "none" : `1px solid ${theme.colors.border}`,
                color: index === 0 ? theme.colors.foregroundMuted : theme.colors.foreground,
              }}
            >
              <span style={{ flex: 1 }}>{part}</span>
              <span>{status}</span>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <div style={panel("inputs", { flex: 1, color: theme.colors.foregroundMuted })}>Release notes…</div>
          <div style={panel("inputs", { fontWeight: 500 })}>Publish</div>
        </div>
        <div
          style={{
            padding: "6px 8px",
            borderRadius: 8,
            borderLeft: `3px solid ${theme.colors.accent}`,
            background: tinted ? mix(theme.colors.accent, 14) : mix(theme.colors.surface2, 35),
          }}
        >
          Needs Paseo 0.19.0 or later.
        </div>
        <div style={panel("app-blocks", { display: "flex", alignItems: "center", gap: 6 })}>
          <span style={{ color: theme.colors.foregroundMuted }}>▶</span>
          <span>Counter app</span>
        </div>
      </div>
      <div style={panel("queue", { alignSelf: "flex-end", borderRadius: 999, padding: "3px 10px", color: theme.colors.foregroundMuted })}>2 queued</div>
    </div>
  );
}

const cardSurface = (theme: PluginTheme): CSSProperties => ({
  borderRadius: 8,
  background: mix(theme.colors.surface2, 35),
  border: `1px solid ${mix(theme.colors.foreground, 10)}`,
});

/** The sample's row of window buttons, 9px tall with 9px of padding; Paseo's own panels start above theirs. */
const WINDOW_BUTTONS_ROW = 27;

function topBarStyle(theme: PluginTheme, topBar: TopBar): CSSProperties {
  switch (topBar) {
    case "fade":
      return { inset: `-${WINDOW_BUTTONS_ROW}px 0 auto`, height: 110, background: `linear-gradient(to bottom, rgba(0, 0, 0, ${isLightTheme(theme) ? 0.05 : 0.43}), transparent)` };
    case "card":
      return {
        inset: "4px 4px auto",
        height: 44,
        ...cardSurface(theme),
      };
    case "none":
      return { display: "none" };
  }
}

function sidebarEdgeStyle(theme: PluginTheme, sidebarEdge: SidebarEdge): CSSProperties {
  const hairline = mix(theme.colors.foreground, 10);
  const line: CSSProperties = { borderRight: `1px solid ${hairline}` };
  switch (sidebarEdge) {
    case "line":
      return line;
    case "ends":
      return { ...line, borderImage: `linear-gradient(to bottom, transparent, ${hairline} 30%, ${hairline} 70%, transparent) 1` };
    case "shade":
      return { background: `linear-gradient(to left, transparent, rgba(0, 0, 0, ${isLightTheme(theme) ? 0.07 : 0.3}) 36px)` };
    case "none":
      return {};
  }
}

function ChatPane({ theme, topBar }: { theme: PluginTheme; topBar: TopBar }) {
  return (
    <div style={{ position: "relative", isolation: "isolate", display: "flex", flexDirection: "column", gap: 10, height: "100%", boxSizing: "border-box", padding: 12, fontSize: 11 }}>
      <div style={{ position: "absolute", zIndex: -1, boxSizing: "border-box", ...topBarStyle(theme, topBar) }} />
      <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
        <span style={{ padding: "4px 8px", borderRadius: 5, background: mix(theme.colors.foreground, 12) }}>Chat</span>
        <span style={{ color: theme.colors.foregroundMuted }}>Diff</span>
      </div>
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
        <div style={skeletonLine(theme, "88%")} />
        <div style={skeletonLine(theme, "72%")} />
        <div style={skeletonLine(theme, "80%")} />
        <div style={skeletonLine(theme, "46%")} />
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
      data-pmono=""
      style={{
        height: "100%",
        boxSizing: "border-box",
        overflow: "hidden",
        padding: `6px 8px 6px ${look.paddingLeft}px`,
        fontFamily: `${look.fontFamily ? `${look.fontFamily}, ` : ""}${MONO}`,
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
