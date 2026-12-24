/**
 * Offers a newer Paseo release or a rebuild of a stale copy: through Paseo's
 * own update card where the page is this host's Vibrancy copy, else (stock
 * Paseo, another device, an older build) as a sidebar item. It rechecks
 * on an interval, not only at load: the client contributes once per renderer
 * launch, and Paseo often stays open for days, so a release published after
 * launch would otherwise never surface until the next restart.
 */

import type { ComponentType } from "react";
import type { PluginClientContext, PluginScreenProps } from "@getpaseo/plugin/client";
import type { PluginCleanup } from "@getpaseo/plugin";

import { checkUpdateRpc, statusRpc } from "../shared/rpc.ts";
import type { VibrancyStatus } from "../shared/rpc.ts";
import { UPDATE_BRIDGE_GLOBAL } from "../shared/update-bridge.ts";
import type { UpdateBridge } from "../shared/update-bridge.ts";
import { nativeUpdatePort, pendingUpdate } from "./native-update.ts";
import { pageRelation } from "./plugin-looks-status.ts";
import type { Page } from "./plugin-looks-status.ts";

const UPDATE_SURFACE_ID = "vibrancy-update";

/** Hourly keeps each client at two unauthenticated GitHub requests an hour, well under the 60/h limit. */
export const RECHECK_INTERVAL_MS = 60 * 60 * 1000;

export type NoticeClient = Pick<PluginClientContext, "rpc" | "addScreen" | "addSidebarItem">;

export type NoticePage = Page & { readonly [UPDATE_BRIDGE_GLOBAL]?: UpdateBridge };

function updateNoticeTitle(status: VibrancyStatus): string | null {
  const pending = pendingUpdate(status);
  if (pending === null) {
    return null;
  }
  return pending.kind === "release" ? `Paseo ${pending.version} available` : "Vibrancy rebuild needed";
}

/** Checks now and every `intervalMs`, connecting Paseo's card or showing, retitling, or removing the sidebar notice to match the latest status. */
export function watchUpdateNotice(
  client: NoticeClient,
  Screen: ComponentType<PluginScreenProps>,
  intervalMs: number = RECHECK_INTERVAL_MS,
  page: NoticePage = globalThis as NoticePage,
): PluginCleanup {
  const bridge = page[UPDATE_BRIDGE_GLOBAL];
  let disconnect: PluginCleanup | null = null;
  let disposed = false;
  let shownTitle: string | null = null;
  let removeNotice: PluginCleanup | null = null;

  function show(title: string | null) {
    if (title === shownTitle) {
      return;
    }
    removeNotice?.();
    removeNotice = null;
    shownTitle = title;
    if (title === null) {
      return;
    }
    const surfaceCleanup = client.addScreen({ id: UPDATE_SURFACE_ID, title: "Vibrancy", Component: Screen });
    const sidebarCleanup = client.addSidebarItem({ id: UPDATE_SURFACE_ID, title, icon: "Sparkles", surface: UPDATE_SURFACE_ID });
    removeNotice = () => {
      sidebarCleanup();
      surfaceCleanup();
    };
  }

  async function refresh() {
    try {
      await client.rpc(checkUpdateRpc, {});
    } catch (error) {
      console.error("[vibrancy] checkUpdateRpc failed", error);
    }
    if (disposed) {
      return;
    }
    try {
      const status = await client.rpc(statusRpc, {});
      if (disposed) {
        return;
      }
      if (bridge !== undefined && pageRelation(page.document?.documentElement ?? null, status.device) === "host") {
        disconnect ??= bridge.connect(nativeUpdatePort(client));
      } else {
        show(updateNoticeTitle(status));
      }
    } catch (error) {
      console.error("[vibrancy] statusRpc failed", error);
    }
  }

  void refresh();
  const timer = setInterval(() => void refresh(), intervalMs);

  return () => {
    disposed = true;
    clearInterval(timer);
    disconnect?.();
    removeNotice?.();
  };
}
