import type { PluginTheme } from "@getpaseo/plugin";
import { SettingsCard, SettingsSection, SettingsSelect, SettingsSwitch } from "@getpaseo/plugin/client/ui";

import { LIQUID_GLASS, materialsFor } from "../shared/vibrancy.ts";
import type { AppAppearance, Material, SidebarEdge, TopBar, VibrancySettings } from "../shared/vibrancy.ts";
import RangeRow from "./RangeRow.tsx";
import type { Vibrancy } from "./use-vibrancy.ts";

const BLUR_STEPS = [0, 10, 20, 30, 40, 50, 60];
const TINT_STEPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

const APPEARANCE_OPTIONS: { label: string; value: AppAppearance }[] = [
  { label: "System", value: "system" },
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
];

const TOP_BAR_OPTIONS: { label: string; value: TopBar }[] = [
  { label: "Fade", value: "fade" },
  { label: "Glass card", value: "card" },
  { label: "None", value: "none" },
];

const SIDEBAR_EDGE_OPTIONS: { label: string; value: SidebarEdge }[] = [
  { label: "Line", value: "line" },
  { label: "Soft shade", value: "shade" },
  { label: "Faded ends", value: "ends" },
  { label: "None", value: "none" },
];

const GLASS_LABELS = new Map<Material, string>(LIQUID_GLASS);

const materialOption = (material: Material) => {
  const glass = GLASS_LABELS.get(material);
  return {
    label: glass
      ? `Liquid Glass · ${glass}`
      : material
          .split("-")
          .map((word) => word[0]!.toUpperCase() + word.slice(1))
          .join(" "),
    value: material,
  };
};

export default function AppearanceSection({ vibrancy, theme, isWeb }: { vibrancy: Vibrancy; theme: PluginTheme; isWeb: boolean }) {
  const { settings, status, appearanceDisabled } = vibrancy;
  const update = (patch: Partial<VibrancySettings>) => vibrancy.update((current) => ({ ...current, ...patch }));
  const blurDisabled = appearanceDisabled || settings.material !== "none";
  const tintDisabled = appearanceDisabled || (status?.platform === "win32" && settings.material === "none");

  return (
    <SettingsSection title="Appearance">
      <SettingsCard>
        <SettingsSelect
          label="Light or dark"
          hint="Light or Dark keeps Paseo in that mode whatever the system is set to"
          value={settings.appearance}
          options={APPEARANCE_OPTIONS}
          onValueChange={(appearance) => update({ appearance })}
          disabled={appearanceDisabled}
        />
        <SettingsSelect
          label="Material"
          value={settings.material}
          options={(status ? materialsFor(status.platform) : [settings.material]).map(materialOption)}
          onValueChange={(material) => update({ material })}
          disabled={appearanceDisabled}
        />
        {/* The host's OS, not this device's: Windows' background materials have a fixed blur, no radius to set. */}
        {(status?.platform ?? "darwin") === "darwin" &&
          (isWeb ? (
            <RangeRow
              label="Blur radius"
              value={settings.blurRadius}
              min={0}
              max={60}
              step={1}
              disabled={blurDisabled}
              theme={theme}
              onChange={(blurRadius) => update({ blurRadius })}
            />
          ) : (
            <SettingsSelect
              label="Blur radius"
              value={String(settings.blurRadius)}
              options={BLUR_STEPS.map((n) => ({ label: String(n), value: String(n) }))}
              onValueChange={(v) => update({ blurRadius: Number(v) })}
              disabled={blurDisabled}
            />
          ))}
        {isWeb ? (
          <RangeRow
            label="Tint"
            value={Math.round(settings.tint * 100)}
            min={0}
            max={100}
            step={1}
            disabled={tintDisabled}
            theme={theme}
            format={(pct) => `${pct}%`}
            onChange={(pct) => update({ tint: pct / 100 })}
          />
        ) : (
          <SettingsSelect
            label="Tint"
            value={String(Math.round(settings.tint * 100))}
            options={TINT_STEPS.map((n) => ({ label: `${n}%`, value: String(n) }))}
            onValueChange={(v) => update({ tint: Number(v) / 100 })}
            disabled={tintDisabled}
          />
        )}
        <SettingsSwitch
          label="Main pane glass"
          value={settings.paneGlass}
          onValueChange={(paneGlass) => update({ paneGlass })}
          disabled={appearanceDisabled}
        />
        <SettingsSwitch
          label="Blur inside the window"
          hint="Behind the message box, its chips and your messages. Off uses less graphics memory"
          value={settings.frostBlur}
          onValueChange={(frostBlur) => update({ frostBlur })}
          disabled={appearanceDisabled}
        />
        <SettingsSelect
          label="Panel bars"
          hint="Behind the tabs and toolbars at the top of each panel. Glass card also covers the sidebar's bottom, Commits and diffs"
          value={settings.topBar}
          options={TOP_BAR_OPTIONS}
          onValueChange={(topBar) => update({ topBar })}
          disabled={appearanceDisabled}
        />
        <SettingsSelect
          label="Sidebar edges"
          hint="Between each sidebar and the main panel. Works with every Panel bars style"
          value={settings.sidebarEdge}
          options={SIDEBAR_EDGE_OPTIONS}
          onValueChange={(sidebarEdge) => update({ sidebarEdge })}
          disabled={appearanceDisabled}
        />
      </SettingsCard>
    </SettingsSection>
  );
}
