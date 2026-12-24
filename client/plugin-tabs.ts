import type { PluginCleanup } from "@getpaseo/plugin";

import { PLUGIN_IDS } from "../shared/plugin-looks.ts";
import type { PluginId } from "../shared/plugin-looks.ts";

/** The plugins whose screens to show: those installed and not switched off. All of them when the config says nothing. */
export function shownPlugins(installed: unknown): readonly PluginId[] {
  if (typeof installed !== "object" || installed === null) {
    return PLUGIN_IDS;
  }
  const entries = installed as Record<string, unknown>;
  return PLUGIN_IDS.filter((id) => {
    const entry = entries[id];
    return typeof entry === "object" && entry !== null && (entry as { enabled?: unknown }).enabled !== false;
  });
}

type PluginTabs = {
  /** Reads the config and reconciles the registered screens with it. `open` stays registered unless its plugin is gone. */
  sync(open?: string | null): Promise<void>;
  dispose(): void;
};

export function createPluginTabs(options: {
  /** The installed plugins by id, as the daemon's config holds them. */
  read(): Promise<unknown>;
  add(plugin: PluginId): PluginCleanup;
}): PluginTabs {
  const registered = new Map<PluginId, PluginCleanup>();
  let disposed = false;
  let latest = 0;

  function reconcile(wanted: readonly PluginId[], open: string | null) {
    for (const [id, remove] of registered) {
      if (!wanted.includes(id)) {
        remove();
        registered.delete(id);
      }
    }
    const order = [...registered.keys()];
    let keep = 0;
    while (keep < order.length && order[keep] === wanted[keep]) {
      keep += 1;
    }
    // Paseo orders tabs by registration, so a plugin that belongs earlier takes the later ones with it.
    // The screen the user is on stays put.
    for (const id of order.slice(keep).reverse()) {
      if (id === open) {
        continue;
      }
      registered.get(id)!();
      registered.delete(id);
    }
    for (const id of wanted) {
      if (!registered.has(id)) {
        registered.set(id, options.add(id));
      }
    }
  }

  return {
    async sync(open = null) {
      const ticket = (latest += 1);
      let installed: unknown;
      try {
        installed = await options.read();
      } catch {
        installed = undefined;
      }
      if (disposed || ticket !== latest) {
        return;
      }
      reconcile(shownPlugins(installed), open);
    },
    dispose() {
      disposed = true;
      for (const remove of registered.values()) {
        remove();
      }
      registered.clear();
    },
  };
}
