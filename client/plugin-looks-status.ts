import { z } from "zod";

import { DEVICE_ATTRIBUTE, PLUGIN_PATCHES_GLOBAL, PLUGIN_PATCH_STATUSES, PLUGIN_LOOKS, patchedInSource } from "../shared/plugin-looks.ts";
import type { PluginId, PluginPatchStatus } from "../shared/plugin-looks.ts";

export type PluginPatchReport = Readonly<Record<string, Readonly<Record<string, PluginPatchStatus>>>>;

const ReportSchema = z.record(z.string(), z.record(z.string(), z.enum(PLUGIN_PATCH_STATUSES)));

export function readPatchReport(page: unknown): PluginPatchReport | null {
  if (typeof page !== "object" || page === null) {
    return null;
  }
  const parsed = ReportSchema.safeParse((page as Record<string, unknown>)[PLUGIN_PATCHES_GLOBAL]);
  return parsed.success ? parsed.data : null;
}

/** How the page this screen runs in relates to the host whose settings it edits. */
export type PageRelation =
  /** pv.js on the host stamped this page with the host's token. */
  | "host"
  /** No token at all: a device with no pv.js, such as stock Paseo. */
  | "unmarked"
  /** Another device's token, or no way to compare. */
  | "other";

export function pageRelation(root: { getAttribute(name: string): string | null } | null, hostDevice: string): PageRelation {
  if (root === null) {
    return "other";
  }
  const device = root.getAttribute(DEVICE_ATTRIBUTE);
  if (device === null) {
    return "unmarked";
  }
  return hostDevice !== "" && device === hostDevice ? "host" : "other";
}

/** The host's page loaded its transform but never saw this plugin: installed, not loaded in this app. */
export function pluginNotLoaded(input: { plugin: PluginId; report: PluginPatchReport | null; page: PageRelation }): boolean {
  return input.page === "host" && input.report !== null && input.report[input.plugin] === undefined;
}

export function partStatusHint(input: {
  plugin: PluginId;
  part: string;
  enabled: boolean;
  report: PluginPatchReport | null;
  page: PageRelation;
  rebuildNeeded: boolean;
}): string | null {
  const spec = PLUGIN_LOOKS[input.plugin].parts.find((part) => part.key === input.part);
  if (spec === undefined || !patchedInSource(spec.kind)) {
    return null;
  }
  switch (input.page) {
    case "other":
      return null;
    case "unmarked":
      return input.rebuildNeeded ? "Rebuild to apply" : null;
    case "host":
      break;
    default: {
      const _exhaustive: never = input.page;
      return _exhaustive;
    }
  }
  if (input.report === null) {
    return "Not applied: this build's plugin hook missed, and a rebuild will not fix that";
  }
  const plugin = input.report[input.plugin];
  if (plugin === undefined) {
    return null;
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

export type Page = {
  readonly document?: { readonly documentElement: { getAttribute(name: string): string | null } };
  readonly location?: { reload(): void };
};

const currentPage = (): Page & Record<string, unknown> => globalThis as Page & Record<string, unknown>;

export type PageLooks = {
  report: PluginPatchReport | null;
  page: PageRelation;
  /** Only on a page that is the host's own: reloading any other page would not apply the host's settings. */
  reload: (() => void) | null;
};

export function readPageLooks(hostDevice: string, page: Page & Record<string, unknown> = currentPage()): PageLooks {
  const relation = pageRelation(page.document?.documentElement ?? null, hostDevice);
  const reload = page.location;
  return {
    report: readPatchReport(page),
    page: relation,
    reload: relation === "host" && reload !== undefined ? () => reload.reload() : null,
  };
}
