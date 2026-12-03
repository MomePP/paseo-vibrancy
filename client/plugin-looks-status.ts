import { z } from "zod";

import { DEVICE_ATTRIBUTE, PLUGIN_PATCHES_GLOBAL, PLUGIN_PATCH_STATUSES, PLUGIN_LOOKS } from "../shared/plugin-looks.ts";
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

export function pageIsOnHostDevice(root: { getAttribute(name: string): string | null } | null, hostDevice: string): boolean {
  return root !== null && hostDevice !== "" && root.getAttribute(DEVICE_ATTRIBUTE) === hostDevice;
}

export function partStatusHint(input: {
  plugin: PluginId;
  part: string;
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

const currentPage = (): Page & Record<string, unknown> => globalThis as Page & Record<string, unknown>;

export type PageLooks = {
  report: PluginPatchReport | null;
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
