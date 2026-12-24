import { useState } from "react";
import { Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { SettingsAction, SettingsCard, SettingsRow, SettingsSection } from "@getpaseo/plugin/client/ui";

import { BUILD_STEPS } from "../shared/build-progress.ts";
import { useBuildConfirm } from "./BuildConfirm.tsx";
import { buildAction, reportSummary, updatesHint } from "./build-state.ts";
import Button from "./Button.tsx";
import type { Vibrancy } from "./use-vibrancy.ts";

export default function BuildSection({ vibrancy, theme }: { vibrancy: Vibrancy; theme: PluginTheme }) {
  const { status, busy, polling, runBuild, checkForUpdates } = vibrancy;
  const { request, primary } = buildAction(status);
  const confirm = useBuildConfirm(theme, (confirmed) => runBuild(confirmed.input, confirmed.successMessage));
  const progress = status?.progress ?? null;
  const progressPercent = progress ? Math.round(progress.fraction * 100) : 0;
  const report = status && status.lastReport.length > 0 ? reportSummary(status.lastReport) : null;
  /** Null until the user decides: open by default only when something was missed. */
  const [reportOpen, setReportOpen] = useState<boolean | null>(null);
  const showReport = reportOpen ?? (report !== null && report.missed > 0);
  const muted = { color: theme.colors.foregroundMuted };

  return (
    <>
      <SettingsSection title="Build">
        <SettingsCard>
          <SettingsRow label="Paseo version" hint={status ? (status.runningVibrancyBuild ? "Vibrancy build" : "Stock Paseo") : undefined}>
            <Text style={muted}>{status?.runningVersion ? `v${status.runningVersion}` : "Unknown"}</Text>
          </SettingsRow>
          <SettingsRow label="Updates" hint={updatesHint(status)} error={polling ? null : (status?.lastError ?? null)}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8 }}>
              <Button theme={theme} label="Check" variant="outline" onPress={checkForUpdates} disabled={busy || polling} />
              <Button
                theme={theme}
                label={request.actionLabel}
                variant={primary ? "primary" : "outline"}
                onPress={() => confirm.ask(request)}
                disabled={busy || polling || status === null}
              />
            </View>
          </SettingsRow>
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
                <Text style={{ minWidth: 36, textAlign: "right", ...muted }}>{progressPercent}%</Text>
              </View>
            </SettingsRow>
          )}
          {status && report && (
            <>
              <SettingsAction
                label="Last build report"
                hint={report.hint}
                actionLabel={showReport ? "Hide" : "Show"}
                onPress={() => setReportOpen(!showReport)}
              />
              {showReport && (
                <View style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
                  {status.lastReport.map((line, index) => (
                    <Text
                      key={index}
                      style={{ color: line.startsWith("MISSED") ? theme.colors.statusDanger : theme.colors.foregroundMuted }}
                    >
                      {line}
                    </Text>
                  ))}
                </View>
              )}
            </>
          )}
        </SettingsCard>
      </SettingsSection>
      {confirm.dialog}
    </>
  );
}
