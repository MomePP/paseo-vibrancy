import type { PluginTheme } from "@getpaseo/plugin";
import { SettingsAction, SettingsCard, SettingsSection, SettingsSelect, SettingsSwitch } from "@getpaseo/plugin/client/ui";

import { TERMINAL_DEFAULTS } from "../shared/vibrancy.ts";
import { useBuildConfirm } from "./BuildConfirm.tsx";
import { REBUILD_REQUEST, applyHint } from "./build-state.ts";
import RangeRow from "./RangeRow.tsx";
import type { Vibrancy } from "./use-vibrancy.ts";

const range = (min: number, max: number, step: number) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1000) / 1000);

/** Native-platform fallbacks for the terminal range rows (discrete steps). */
const FONT_SIZE_STEPS = range(8, 32, 0.5);
const LINE_HEIGHT_STEPS = range(1, 2, 0.05);
const PADDING_STEPS = range(0, 40, 1);

const WEIGHT_OPTIONS = range(100, 900, 100).map((n) => ({ label: String(n), value: String(n) }));
const CURSOR_OPTIONS = [
  { label: "Bar", value: "bar" as const },
  { label: "Block", value: "block" as const },
  { label: "Underline", value: "underline" as const },
];
const ANSI_OPTIONS = [
  { label: "Oxocarbon", value: "oxocarbon" as const },
  { label: "Paseo default", value: "paseo" as const },
];

export default function TerminalSection({ vibrancy, theme, isWeb }: { vibrancy: Vibrancy; theme: PluginTheme; isWeb: boolean }) {
  const { settings, settingsLoaded, ghostty, updateTerminal, status, needsRebuild, busy, polling, runBuild } = vibrancy;
  const confirm = useBuildConfirm(theme, (confirmed) => runBuild(confirmed.input, confirmed.successMessage));
  const terminal = settings.terminal;
  const terminalDisabled = !settingsLoaded;
  const overridden = new Set(Object.keys(ghostty));
  const ghosttyHint = (key: string, hint?: string): string | undefined =>
    overridden.has(key) ? "Set by Ghostty config" : hint;

  return (
    <>
      <SettingsSection title="Terminal">
        <SettingsCard>
          {/* Always here, so nothing below it shifts while a slider is dragged. */}
          <SettingsAction
            label="Apply terminal changes"
            hint={applyHint(status, polling)}
            actionLabel={REBUILD_REQUEST.actionLabel}
            onPress={() => confirm.ask(REBUILD_REQUEST)}
            disabled={!needsRebuild || busy || polling}
          />
          <SettingsSwitch
            label="Follow Ghostty config"
            hint={
              overridden.has("fontFamily")
                ? "Ghostty's values win over the rows below; font family is also set by Ghostty config"
                : "Ghostty's values win over the rows below"
            }
            value={terminal.followGhostty}
            onValueChange={(followGhostty) => updateTerminal({ followGhostty })}
            disabled={terminalDisabled}
          />
          <SettingsSwitch
            label="Use Paseo's Code size"
            hint="Font size follows Settings > Appearance > Code"
            value={terminal.fontSize === null}
            onValueChange={(useCode) => updateTerminal({ fontSize: useCode ? null : TERMINAL_DEFAULTS.fontSize })}
            disabled={terminalDisabled}
          />
          {isWeb ? (
            <RangeRow
              label="Font size"
              value={terminal.fontSize ?? TERMINAL_DEFAULTS.fontSize}
              min={8}
              max={32}
              step={0.5}
              disabled={terminalDisabled || terminal.fontSize === null}
              theme={theme}
              format={(size) => (terminal.fontSize === null ? "Paseo's Code size" : `${size} pt`)}
              onChange={(fontSize) => updateTerminal({ fontSize })}
            />
          ) : (
            <SettingsSelect
              label="Font size"
              value={String(terminal.fontSize ?? TERMINAL_DEFAULTS.fontSize)}
              options={FONT_SIZE_STEPS.map((n) => ({ label: `${n} pt`, value: String(n) }))}
              onValueChange={(v) => updateTerminal({ fontSize: Number(v) })}
              disabled={terminalDisabled || terminal.fontSize === null}
            />
          )}
          {isWeb ? (
            <RangeRow
              label="Line height"
              value={terminal.lineHeight}
              min={1}
              max={2}
              step={0.05}
              disabled={terminalDisabled || overridden.has("lineHeight")}
              theme={theme}
              format={(n) => ghosttyHint("lineHeight") ?? n.toFixed(2)}
              onChange={(lineHeight) => updateTerminal({ lineHeight })}
            />
          ) : (
            <SettingsSelect
              label="Line height"
              hint={ghosttyHint("lineHeight")}
              value={terminal.lineHeight.toFixed(2)}
              options={LINE_HEIGHT_STEPS.map((n) => ({ label: n.toFixed(2), value: n.toFixed(2) }))}
              onValueChange={(v) => updateTerminal({ lineHeight: Number(v) })}
              disabled={terminalDisabled || overridden.has("lineHeight")}
            />
          )}
          <SettingsSelect
            label="Font weight"
            hint={ghosttyHint("fontWeight")}
            value={String(terminal.fontWeight)}
            options={WEIGHT_OPTIONS}
            onValueChange={(v) => updateTerminal({ fontWeight: Number(v) })}
            disabled={terminalDisabled || overridden.has("fontWeight")}
          />
          <SettingsSelect
            label="Bold weight"
            hint={ghosttyHint("fontWeightBold")}
            value={String(terminal.fontWeightBold)}
            options={WEIGHT_OPTIONS}
            onValueChange={(v) => updateTerminal({ fontWeightBold: Number(v) })}
            disabled={terminalDisabled || overridden.has("fontWeightBold")}
          />
          <SettingsSelect
            label="Cursor"
            hint={ghosttyHint("cursorStyle")}
            value={terminal.cursorStyle}
            options={CURSOR_OPTIONS}
            onValueChange={(cursorStyle) => updateTerminal({ cursorStyle })}
            disabled={terminalDisabled || overridden.has("cursorStyle")}
          />
          {isWeb ? (
            <RangeRow
              label="Left padding"
              value={terminal.paddingLeft}
              min={0}
              max={40}
              step={1}
              disabled={terminalDisabled}
              theme={theme}
              format={(px) => `${px} px`}
              onChange={(paddingLeft) => updateTerminal({ paddingLeft })}
            />
          ) : (
            <SettingsSelect
              label="Left padding"
              value={String(terminal.paddingLeft)}
              options={PADDING_STEPS.map((n) => ({ label: `${n} px`, value: String(n) }))}
              onValueChange={(v) => updateTerminal({ paddingLeft: Number(v) })}
              disabled={terminalDisabled}
            />
          )}
          <SettingsSelect
            label="Terminal colours"
            value={terminal.ansi}
            options={ANSI_OPTIONS}
            onValueChange={(ansi) => updateTerminal({ ansi })}
            disabled={terminalDisabled}
          />
        </SettingsCard>
      </SettingsSection>
      {confirm.dialog}
    </>
  );
}

