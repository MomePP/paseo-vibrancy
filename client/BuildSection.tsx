import { Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { SettingsAction, SettingsCard, SettingsRow, SettingsSection } from "@getpaseo/plugin/client/ui";

import { BUILD_STEPS } from "../shared/build-progress.ts";
import { compareVersions } from "../shared/version.ts";
import type { Vibrancy } from "./use-vibrancy.ts";

export default function BuildSection({ vibrancy, theme }: { vibrancy: Vibrancy; theme: PluginTheme }) {
  const { status, busy, polling, needsRebuild, runBuild, checkForUpdates } = vibrancy;
  const latest = status?.latest ?? null;
  const updateAvailable =
    latest !== null && status?.runningVersion != null && compareVersions(latest.version, status.runningVersion) > 0;
  const progress = status?.progress ?? null;
  const progressPercent = progress ? Math.round(progress.fraction * 100) : 0;

  return (
    <SettingsSection title="Build">
      <SettingsCard>
        {needsRebuild && <SettingsRow label="Rebuild to apply changes" hint="Terminal changes apply to the next build." />}
        <SettingsRow label="Running version" hint={status?.runningVersion ?? "Unknown"} />
        <SettingsRow label="Built from" hint={status?.builtFrom ?? "Not a Vibrancy build"} />
        <SettingsRow label="Latest release" hint={latest?.version ?? "Unknown"} />
        {status && status.lastReport.length > 0 && (
          <SettingsRow label="Last build report">
            <View>
              {status.lastReport.map((line, index) => (
                <Text
                  key={index}
                  style={{ color: line.startsWith("MISSED") ? theme.colors.statusDanger : theme.colors.foreground }}
                >
                  {line}
                </Text>
              ))}
            </View>
          </SettingsRow>
        )}
        {progress && (
          <SettingsRow
            label={
              progress.step === "restart" ? "Restarting Paseo" : BUILD_STEPS.find((s) => s.id === progress.step)!.label
            }
            hint={progress.detail ?? undefined}
          >
            <View style={{ width: 180, flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ flex: 1, height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: theme.colors.border }}>
                <View style={{ width: `${progressPercent}%`, height: "100%", backgroundColor: theme.colors.accent }} />
              </View>
              <Text style={{ minWidth: 36, textAlign: "right", color: theme.colors.foregroundMuted }}>{progressPercent}%</Text>
            </View>
          </SettingsRow>
        )}
        <SettingsAction label="Check for updates" actionLabel="Check" onPress={checkForUpdates} disabled={busy || polling} />
        {updateAvailable && latest ? (
          <SettingsAction
            label="Update & restart"
            hint={`Builds Paseo ${latest.version}, restarts Paseo and interrupts running agents`}
            actionLabel="Update & restart"
            onPress={() => runBuild({ version: latest.version, restart: true }, `Updated to ${latest.version}`)}
            disabled={busy || polling}
          />
        ) : (
          <SettingsAction
            label="Rebuild & restart"
            hint="Restarts Paseo and interrupts running agents"
            actionLabel="Rebuild & restart"
            onPress={() => runBuild({ restart: true }, "Rebuilt the Vibrancy copy")}
            disabled={busy || polling}
          />
        )}
      </SettingsCard>
    </SettingsSection>
  );
}
