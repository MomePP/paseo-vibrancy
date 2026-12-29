/** One tab of the Vibrancy settings: `tab` picks its sections, and the wide layouts put a live preview beside them. */

import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { View } from "react-native";

import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsAction, SettingsCard } from "@getpaseo/plugin/client/ui";

import { PLUGIN_LOOKS, withPluginLook } from "../shared/plugin-looks.ts";
import type { PluginId } from "../shared/plugin-looks.ts";
import AppearanceSection from "./AppearanceSection.tsx";
import BuildSection from "./BuildSection.tsx";
import GeneralSections from "./GeneralSections.tsx";
import { rememberWidth, rememberedWidth } from "./host-state.ts";
import PluginLooksSection from "./PluginLooksSection.tsx";
import { readPageLooks } from "./plugin-looks-status.ts";
import Preview from "./Preview.tsx";
import type { PreviewKind } from "./Preview.tsx";
import { useStickyInHost } from "./sticky-in-host.ts";
import TerminalSection from "./TerminalSection.tsx";
import type { PageTab } from "./tabs.ts";
import { useVibrancy } from "./use-vibrancy.ts";
import { useWideHostColumn } from "./wide-host-column.ts";

/** A 1440px window leaves 715 beside the sidebar, the Hosts column of a plugin on several hosts and a scrollbar that takes space. */
const TWO_COLUMN_MIN = 680;
/** The host's own margin below each section, so the columns sit as far apart as the cards stack. */
const COLUMN_GAP = 24;

type VibrancyScreenProps = PluginSurfaceProps & {
  tab: PageTab;
  openSettings(id: string): void;
};

export default function VibrancyScreen({ theme, layout, host, tab, openSettings }: VibrancyScreenProps) {
  const vibrancy = useVibrancy(host.id);
  const { settings, status, ghostty, runningVibrancyBuild } = vibrancy;
  const [floatingPart, setFloatingPart] = useState("menus");
  const isWeb = layout.platform === "web";
  const rootRef = useRef<View>(null);
  useWideHostColumn(rootRef, isWeb && !layout.compact);
  const [width, setWidth] = useState(rememberedWidth);
  const twoColumns = isWeb && !layout.compact && width >= TWO_COLUMN_MIN;
  useStickyInHost(rootRef, twoColumns);

  const pageLooks = readPageLooks(status?.device ?? "");
  const pluginSection = (plugin: PluginId) => (
    <PluginLooksSection
      plugin={plugin}
      look={settings.plugins[plugin]}
      disabled={vibrancy.appearanceDisabled}
      report={pageLooks.report}
      page={pageLooks.page}
      rebuildNeeded={vibrancy.needsRebuild}
      onReload={pageLooks.reload}
      onEnabledChange={(id, enabled) =>
        vibrancy.update((current) => ({ ...current, plugins: withPluginLook(current.plugins, id, { enabled }) }))
      }
      onModeChange={(id, part, mode) => {
        if (PLUGIN_LOOKS[id].parts.some((spec) => spec.key === part && spec.kind === "floating")) {
          setFloatingPart(part);
        }
        vibrancy.update((current) => ({ ...current, plugins: withPluginLook(current.plugins, id, { part, mode }) }));
      }}
    />
  );

  const sections: ReactNode = (() => {
    switch (tab) {
      case "appearance":
        return <AppearanceSection vibrancy={vibrancy} theme={theme} isWeb={isWeb} />;
      case "terminal":
        return <TerminalSection vibrancy={vibrancy} theme={theme} isWeb={isWeb} />;
      case "general":
        return <GeneralSections vibrancy={vibrancy} />;
      case "build":
        return <BuildSection vibrancy={vibrancy} theme={theme} />;
      case "better-paseo":
      case "genui":
        return pluginSection(tab);
    }
  })();

  const previewKind: PreviewKind | null =
    tab === "general" || tab === "build" ? null : tab === "appearance" ? "window" : tab;
  const notBuilt = status !== null && !runningVibrancyBuild;

  return (
    <View
      ref={rootRef}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width;
        rememberWidth(next);
        setWidth(next);
      }}
    >
      {notBuilt && tab !== "build" && (
        <View style={{ marginBottom: COLUMN_GAP }}>
          <SettingsCard>
            <SettingsAction
              label="Not running the Vibrancy build"
              hint="Build it to use the live controls"
              actionLabel="Open Build"
              onPress={() => openSettings("build")}
            />
          </SettingsCard>
        </View>
      )}
      {twoColumns && previewKind !== null ? (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: COLUMN_GAP }}>
          <View style={{ flex: 5, minWidth: 0 }}>{sections}</View>
          {/* A DOM element because React Native's style types have no `position: sticky`. */}
          <div style={{ flex: 4, minWidth: 0, position: "sticky", top: 16 }}>
            <Preview
              theme={theme}
              settings={settings}
              ghostty={ghostty}
              platform={status?.platform ?? "darwin"}
              runningVibrancyBuild={runningVibrancyBuild}
              kind={previewKind}
              floatingPart={floatingPart}
            />
          </div>
        </View>
      ) : (
        sections
      )}
    </View>
  );
}
