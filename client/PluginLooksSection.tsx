import { SettingsAction, SettingsCard, SettingsSection, SettingsSelect, SettingsSwitch } from "@getpaseo/plugin/client/ui";

import { PLUGIN_LOOKS } from "../shared/plugin-looks.ts";
import type { LookMode, PluginId } from "../shared/plugin-looks.ts";
import { partStatusHint } from "./plugin-looks-status.ts";
import type { PluginPatchReport } from "./plugin-looks-status.ts";

const MODE_LABELS: Readonly<Record<Exclude<LookMode, "stock">, string>> = {
  glass: "Glass",
  flat: "Flat",
  borderless: "Borderless",
};

type PluginLooksSectionProps = {
  plugin: PluginId;
  look: { readonly enabled: boolean; readonly parts: Readonly<Record<string, LookMode>> };
  disabled: boolean;
  /** Null while this page's statuses are not known: another device's, or none loaded yet. */
  report: PluginPatchReport | null;
  /** Whether the statuses describe the host this screen edits; false hides them. */
  reportIsForHost: boolean;
  onEnabledChange(plugin: PluginId, enabled: boolean): void;
  onModeChange(plugin: PluginId, part: string, mode: LookMode): void;
  /** Null where the client has no page to reload. */
  onReload: (() => void) | null;
};

/**
 * One plugin's settings: a switch for the whole plugin, then a row per part. Most parts follow a change at once;
 * a flat look, and a plugin that was off when it loaded, apply on the next load, so the section offers a reload.
 */
export default function PluginLooksSection(props: PluginLooksSectionProps) {
  const { plugin, look, disabled, report, reportIsForHost, onReload } = props;
  const spec = PLUGIN_LOOKS[plugin];
  return (
    <SettingsSection title={spec.label}>
      <SettingsCard>
        <SettingsSwitch
          label={`Restyle ${spec.label}`}
          hint="Off leaves every part below as the plugin draws it"
          value={look.enabled}
          onValueChange={(enabled) => props.onEnabledChange(plugin, enabled)}
          disabled={disabled}
        />
        {spec.parts.map((part) => {
          const mode = look.parts[part.key] ?? part.default;
          const status = reportIsForHost ? partStatusHint({ plugin, part: part.key, enabled: look.enabled, report }) : null;
          return (
            <SettingsSelect<LookMode>
              key={part.key}
              label={part.label}
              hint={status ?? undefined}
              value={mode}
              options={part.modes.map((option) => ({ label: option === "stock" ? part.stockLabel : MODE_LABELS[option], value: option }))}
              onValueChange={(next) => props.onModeChange(plugin, part.key, next)}
              disabled={disabled || !look.enabled}
            />
          );
        })}
        {onReload !== null && (
          <SettingsAction
            label="Reload Paseo"
            hint="Flat looks, and a plugin that was off when it loaded, apply when the plugin loads"
            actionLabel="Reload"
            onPress={onReload}
          />
        )}
      </SettingsCard>
    </SettingsSection>
  );
}
