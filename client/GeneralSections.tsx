import { SettingsCard, SettingsSection, SettingsSwitch } from "@getpaseo/plugin/client/ui";

import type { Vibrancy } from "./use-vibrancy.ts";

export default function GeneralSections({ vibrancy }: { vibrancy: Vibrancy }) {
  const { settings, appearanceDisabled } = vibrancy;
  return (
    <>
      <SettingsSection title="Tabs">
        <SettingsCard>
          <SettingsSwitch
            label="Open files in a new tab"
            hint="Files and Changes never replace the focused file tab"
            value={settings.openFilesInNewTab}
            onValueChange={(openFilesInNewTab) => vibrancy.update((current) => ({ ...current, openFilesInNewTab }))}
            disabled={appearanceDisabled}
          />
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title="Browser">
        <SettingsCard>
          <SettingsSwitch
            label="WebHID device chooser"
            hint="Pages in browser tabs can ask for a HID device; you pick it in a dialog"
            value={settings.webHidChooser}
            onValueChange={(webHidChooser) => vibrancy.update((current) => ({ ...current, webHidChooser }))}
            disabled={appearanceDisabled}
          />
        </SettingsCard>
      </SettingsSection>
    </>
  );
}
