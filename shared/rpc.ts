import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

import { BUILD_STEPS } from "./build-progress.ts";
import { GhosttyTerminalSchema, VibrancySettingsSchema } from "./vibrancy.ts";

const ReleaseSchema = z.object({
  version: z.string(),
  zipUrl: z.string(),
  size: z.number(),
  /** sha512 from electron-builder's mac yml, or GitHub's sha256 asset digest on Windows; hex either way. */
  algorithm: z.enum(["sha512", "sha256"]),
  digest: z.string(),
});

export type Release = z.infer<typeof ReleaseSchema>;

const BuildProgressSchema = z.object({
  step: z.enum([...BUILD_STEPS.map((s) => s.id), "restart"]),
  fraction: z.number(),
  detail: z.string().nullable(),
});

const VibrancyStatusSchema = z.object({
  /** The host's OS: decides which materials and controls the client offers. Servers before Windows support only ran on macOS. */
  platform: z.enum(["darwin", "win32"]).catch("darwin"),
  /** Names the host device, to compare with `data-pv-device` on the page; "" from a server that predates it. */
  device: z.string().catch(""),
  runningVersion: z.string().nullable(),
  runningVibrancyBuild: z.boolean(),
  builtFrom: z.string().nullable(),
  fingerprintMatches: z.boolean(),
  /** The fingerprint a build made now would carry. */
  nextFingerprint: z.string(),
  /** What the host's Ghostty config sets, while the saved settings follow it. */
  ghostty: GhosttyTerminalSchema,
  latest: ReleaseSchema.nullable(),
  lastReport: z.array(z.string()),
  lastError: z.string().nullable(),
  building: z.boolean(),
  progress: BuildProgressSchema.nullable(),
});

export type VibrancyStatus = z.infer<typeof VibrancyStatusSchema>;

export const statusRpc = defineRpc({
  name: "vibrancy.status",
  input: z.object({}),
  output: VibrancyStatusSchema,
});

export const checkUpdateRpc = defineRpc({
  name: "vibrancy.check-update",
  input: z.object({}),
  output: z.object({
    release: ReleaseSchema.nullable(),
    error: z.string().nullable(),
  }),
});

export const buildRpc = defineRpc({
  name: "vibrancy.build",
  input: z.object({
    version: z.string().optional(),
    restart: z.boolean(),
  }),
  output: z.object({
    ok: z.boolean(),
    report: z.array(z.string()),
    error: z.string().nullable(),
  }),
});

export const getSettingsRpc = defineRpc({
  name: "vibrancy.get-settings",
  input: z.object({}),
  output: VibrancySettingsSchema,
});

export const setSettingsRpc = defineRpc({
  name: "vibrancy.set-settings",
  input: VibrancySettingsSchema,
  output: VibrancySettingsSchema,
});
