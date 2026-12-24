/**
 * Answers Paseo's own update card and Updates settings with the Vibrancy
 * build: a newer Paseo release to download and patch, or a rebuild of the
 * running one. Paseo draws all of it.
 */

import type { PluginClientContext } from "@getpaseo/plugin/client";

import { buildPlan, overallFraction } from "../shared/build-progress.ts";
import { buildRpc, checkUpdateRpc, statusRpc } from "../shared/rpc.ts";
import type { VibrancyStatus } from "../shared/rpc.ts";
import type { UpdateCheckResult, UpdateDownloadProgress, UpdateInstallResult, UpdatePort } from "../shared/update-bridge.ts";
import { compareVersions } from "../shared/version.ts";

const BUILD_POLL_MS = 500;

export type PendingUpdate = { kind: "release"; version: string } | { kind: "rebuild" };

export function pendingUpdate(status: VibrancyStatus): PendingUpdate | null {
  if (status.latest !== null && status.runningVersion !== null) {
    if (compareVersions(status.latest.version, status.runningVersion) > 0) {
      return { kind: "release", version: status.latest.version };
    }
  }
  return status.runningVibrancyBuild && !status.fingerprintMatches ? { kind: "rebuild" } : null;
}

function checkResult(status: VibrancyStatus): UpdateCheckResult {
  const pending = pendingUpdate(status);
  return {
    hasUpdate: pending !== null,
    // Not a "Download" button, which would not say that Paseo restarts.
    readyToInstall: pending !== null,
    downloading: false,
    currentVersion: status.runningVersion,
    // Paseo prints this after a "v" and remembers a dismissed card by it, so a
    // rebuild names the build it would make: the next change shows again.
    latestVersion:
      pending?.kind === "release"
        ? pending.version
        : pending && `${status.runningVersion} (Vibrancy ${status.nextFingerprint.slice(0, 7)})`,
    body: null,
    date: null,
    errorMessage: null,
  };
}

/** Paseo's progress bar counts the download alone; the steps after it show as "Installing". */
function downloadProgress(status: VibrancyStatus, version: string | null): UpdateDownloadProgress {
  if (status.progress?.step !== "download") {
    return null;
  }
  const share = overallFraction(buildPlan(true, status.platform), "download", 1);
  return { version, percent: (status.progress.fraction / share) * 100, transferred: 0, total: 0, bytesPerSecond: 0 };
}

export function nativeUpdatePort(client: Pick<PluginClientContext, "rpc">, pollMs: number = BUILD_POLL_MS): UpdatePort {
  const failed = (message: string): UpdateInstallResult => ({ installed: false, version: null, message, errorMessage: message });

  return {
    async check({ intent }) {
      // The notice watcher already asks GitHub every hour; only a click asks again.
      const checked = intent === "manual" ? await client.rpc(checkUpdateRpc, {}) : null;
      const result = checkResult(await client.rpc(statusRpc, {}));
      return { ...result, errorMessage: result.hasUpdate ? null : (checked?.error ?? null) };
    },

    async install(onProgress) {
      const pending = pendingUpdate(await client.rpc(statusRpc, {}));
      const version = pending?.kind === "release" ? pending.version : null;
      const queued = await client.rpc(buildRpc, version === null ? { restart: true } : { version, restart: true });
      if (!queued.ok) {
        return failed(queued.error ?? "Build already running");
      }
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, pollMs));
        const status = await client.rpc(statusRpc, {});
        if (status.lastError !== null && !status.building) {
          return failed(status.lastError);
        }
        if (status.progress?.step === "restart") {
          return { installed: true, version, message: "Vibrancy build finished. Paseo is restarting." };
        }
        if (!status.building) {
          return failed("The build stopped before it finished.");
        }
        onProgress(downloadProgress(status, version));
      }
    },
  };
}
