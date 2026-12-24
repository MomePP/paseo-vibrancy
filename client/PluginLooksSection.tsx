import { SettingsAction, SettingsCard, SettingsSection, SettingsSelect, SettingsSwitch } from "@getpaseo/plugin/client/ui";

import { PLUGIN_LOOKS } from "../shared/plugin-looks.ts";
import type { LookMode, PluginId } from "../shared/plugin-looks.ts";
import { partStatusHint, pluginNotLoaded } from "./plugin-looks-status.ts";
import type { PageRelation, PluginPatchReport } from "./plugin-looks-status.ts";

const MODE_LABELS: Readonly<Record<Exclude<LookMode, "stock">, string>> = {
  glass: "Glass",
  flat: "Flat",
  borderless: "Borderless",
};

type PluginLooksSectionProps = {
  plugin: PluginId;
  look: { readonly enabled: boolean; readonly parts: Readonly<Record<string, LookMode>> };
  disabled: boolean;
  report: PluginPatchReport | null;
  page: PageRelation;
  rebuildNeeded: boolean;
  onEnabledChange(plugin: PluginId, enabled: boolean): void;
  onModeChange(plugin: PluginId, part: string, mode: LookMode): void;
  onReload: (() => void) | null;
};

export default function PluginLooksSection(props: PluginLooksSectionProps) {
  const { plugin, look, disabled, report, page, rebuildNeeded, onReload } = props;
  const spec = PLUGIN_LOOKS[plugin];
  return (
    <SettingsSection title={spec.label}>
      <SettingsCard>
        <SettingsSwitch
          label={`Restyle ${spec.label}`}
          hint={
            pluginNotLoaded({ plugin, report, page })
              ? "Not loaded in this app, so nothing below shows yet"
              : "Off leaves every part below as the plugin draws it"
          }
          value={look.enabled}
          onValueChange={(enabled) => props.onEnabledChange(plugin, enabled)}
          disabled={disabled}
        />
        {spec.parts.map((part) => {
          const mode = look.parts[part.key];
          const status = partStatusHint({ plugin, part: part.key, enabled: look.enabled, report, page, rebuildNeeded });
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
