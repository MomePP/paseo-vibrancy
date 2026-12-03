import { z } from "zod";

import { DEVICE_ATTRIBUTE, PLUGIN_PATCHES_GLOBAL, PLUGIN_PATCH_STATUSES, PLUGIN_LOOKS } from "../shared/plugin-looks.ts";
import type { PluginId, PluginPatchStatus } from "../shared/plugin-looks.ts";

export type PluginPatchReport = Readonly<Record<string, Readonly<Record<string, PluginPatchStatus>>>>;

const ReportSchema = z.record(z.string(), z.record(z.string(), z.enum(PLUGIN_PATCH_STATUSES)));

/**
 * What the build's plugin transform recorded in this page, or null when the page has none: a build made
 * before the transform existed, or no page at all (a native client).
 */
export function readPatchReport(page: unknown): PluginPatchReport | null {
  if (typeof page !== "object" || page === null) {
    return null;
  }
  const parsed = ReportSchema.safeParse((page as Record<string, unknown>)[PLUGIN_PATCHES_GLOBAL]);
  return parsed.success ? parsed.data : null;
}

/**
 * Whether this page belongs to the device the screen edits. The statuses describe what this page loaded,
 * so for another host they would be wrong, not just stale; with no way to tell, they stay hidden.
 */
export function pageIsOnHostDevice(root: { getAttribute(name: string): string | null } | null, hostDevice: string): boolean {
  return root !== null && hostDevice !== "" && root.getAttribute(DEVICE_ATTRIBUTE) === hostDevice;
}

/** The line under a part's row: whether its source patch took, or null where there is nothing to say. */
export function partStatusHint(input: {
  plugin: PluginId;
  part: string;
  /** The saved master switch; the page's own attribute may still say otherwise until pv.js applies it. */
  enabled: boolean;
  report: PluginPatchReport | null;
}): string | null {
  const spec = PLUGIN_LOOKS[input.plugin].parts.find((part) => part.key === input.part);
  if (spec === undefined || spec.kind === "floating") {
    return null;
  }
  if (input.report === null) {
    return "Rebuild to apply";
  }
  const plugin = input.report[input.plugin];
  if (plugin === undefined) {
    return "Plugin not loaded";
  }
  switch (plugin[input.part]) {
    case "applied":
      return input.enabled ? "Applied" : "Off";
    case "skipped":
      return input.enabled ? "Reload to apply" : "Off";
    case "partial":
      return "Partly applied: this version of the plugin has changed code the patch looks for";
    case "missed":
      return "Not applied: this version of the plugin has changed code the patch looks for";
    case undefined:
      return "Rebuild to apply";
  }
}

type Page = {
  readonly document?: { readonly documentElement: { getAttribute(name: string): string | null } };
  readonly location?: { reload(): void };
};

/** This page's globals as the screen reads them; the plugin's types carry no DOM, and a native client has none. */
const currentPage = (): Page & Record<string, unknown> => globalThis as Page & Record<string, unknown>;

export type PageLooks = {
  report: PluginPatchReport | null;
  /** False hides the statuses: they describe this page, not the host the screen edits. */
  reportIsForHost: boolean;
  reload: (() => void) | null;
};

export function readPageLooks(hostDevice: string): PageLooks {
  const page = currentPage();
  const reload = page.location;
  return {
    report: readPatchReport(page),
    reportIsForHost: pageIsOnHostDevice(page.document?.documentElement ?? null, hostDevice),
    reload: reload === undefined ? null : () => reload.reload(),
  };
}
