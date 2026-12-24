/**
 * Paseo draws one native tab per settings screen, in registration order, so
 * each tab of the page is a screen of its own. Paseo runs this entry once per
 * connected host in one renderer, so it must never write per-device state into
 * the document; `pv.js` applies each device's appearance from its own settings
 * file.
 */

import { useEffect } from "react";
import type { ComponentType } from "react";
import type { PluginClientContext, PluginSurfaceProps } from "@getpaseo/plugin/client";
import type { PluginCleanup } from "@getpaseo/plugin";
import { SidebarRow } from "@getpaseo/plugin/client/ui";

import { watchUpdateNotice } from "./client/update-notice.ts";
import VibrancyScreen from "./client/VibrancyScreen.tsx";
import { createPluginTabs } from "./client/plugin-tabs.ts";
import { BASE_TABS, PLUGIN_TAB_ICONS, pluginTabTitle } from "./client/tabs.ts";
import type { PageTab } from "./client/tabs.ts";

export default function contribute(client: PluginClientContext): PluginCleanup {
  const openSettings = (id: string) => client.openSettings(id);
  const screens = new Map<PageTab, ComponentType<PluginSurfaceProps>>();
  const screenFor = (tab: PageTab) => {
    let screen = screens.get(tab);
    if (screen === undefined) {
      screen = (props) => {
        useEffect(() => {
          void pluginTabs.sync(tab);
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, []);
        return <VibrancyScreen {...props} tab={tab} openSettings={openSettings} />;
      };
      screens.set(tab, screen);
    }
    return screen;
  };

  const cleanups = BASE_TABS.map((tab) =>
    client.addSettingsScreen({ id: tab.id, title: tab.title, icon: tab.icon, Component: screenFor(tab.id) }),
  );

  // Another plugin's tab shows only while that plugin is installed, so the list is checked at load and on every mount.
  const pluginTabs = createPluginTabs({
    read: async () => (await client.paseo.config.get()).config.plugins,
    add: (plugin) =>
      client.addSettingsScreen({
        id: plugin,
        title: pluginTabTitle(plugin),
        icon: PLUGIN_TAB_ICONS[plugin],
        Component: screenFor(plugin),
      }),
  });
  void pluginTabs.sync();

  cleanups.push(
    client.addCommandCenterItem({
      id: "vibrancy-settings",
      title: "Vibrancy settings",
      icon: "Sparkles",
      keywords: ["glass", "blur", "tint", "appearance"],
      context: "global",
      onSelect: () => openSettings("appearance"),
    }),
    client.addCommandCenterItem({
      id: "vibrancy-build",
      title: "Update or rebuild Vibrancy",
      icon: "Hammer",
      keywords: ["update", "build", "restart"],
      context: "global",
      onSelect: () => openSettings("build"),
    }),
  );

  const noticeCleanup = watchUpdateNotice(client, () => <SidebarRow icon="Sparkles" onPress={() => openSettings("build")} />);

  return () => {
    noticeCleanup();
    pluginTabs.dispose();
    for (const cleanup of cleanups.reverse()) {
      cleanup();
    }
  };
}
