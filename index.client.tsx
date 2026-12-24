/**
 * Paseo draws one native tab per settings screen, in registration order, so
 * each tab of the page is a screen of its own. Paseo runs this entry once per
 * connected host in one renderer, so it must never write per-device state into
 * the document; `pv.js` applies each device's appearance from its own settings
 * file.
 */

import type { ComponentType } from "react";
import type { PluginClientContext, PluginSurfaceProps } from "@getpaseo/plugin/client";
import type { PluginCleanup } from "@getpaseo/plugin";
import { ScrollView } from "@getpaseo/plugin/client/ui";

import { watchUpdateNotice } from "./client/update-notice.ts";
import VibrancyScreen from "./client/VibrancyScreen.tsx";
import { PLUGIN_IDS } from "./shared/plugin-looks.ts";
import { BASE_TABS, PLUGIN_TAB_ICONS, pluginTabTitle } from "./client/tabs.ts";
import type { PageTab } from "./client/tabs.ts";

export default function contribute(client: PluginClientContext): PluginCleanup {
  const openSettings = (id: string) => client.openSettings(id);
  const screens = new Map<PageTab, ComponentType<PluginSurfaceProps>>();
  const screenFor = (tab: PageTab) => {
    let screen = screens.get(tab);
    if (screen === undefined) {
      screen = (props) => <VibrancyScreen {...props} tab={tab} openSettings={openSettings} />;
      screens.set(tab, screen);
    }
    return screen;
  };

  const cleanups = BASE_TABS.map((tab) =>
    client.addSettingsScreen({ id: tab.id, title: tab.title, icon: tab.icon, Component: screenFor(tab.id) }),
  );

  for (const plugin of PLUGIN_IDS) {
    cleanups.push(
      client.addSettingsScreen({
        id: plugin,
        title: pluginTabTitle(plugin),
        icon: PLUGIN_TAB_ICONS[plugin],
        Component: screenFor(plugin),
      }),
    );
  }

  // A plain screen gets no scroll container from the host, unlike a settings screen, so it brings its own.
  const noticeCleanup = watchUpdateNotice(client, (props) => (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 24, paddingVertical: 16 }}>
      <VibrancyScreen {...props} tab="build" openSettings={openSettings} />
    </ScrollView>
  ));

  return () => {
    noticeCleanup();
    for (const cleanup of cleanups.reverse()) {
      cleanup();
    }
  };
}
