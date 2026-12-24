import { BUILD_STEPS } from "../shared/build-progress.ts";
import type { VibrancyStatus } from "../shared/rpc.ts";
import { pendingUpdate } from "./native-update.ts";

/** A build that restarts Paseo, with the words to ask the user first. */
export type BuildRequest = {
  title: string;
  actionLabel: string;
  input: { version?: string; restart: true };
  successMessage: string;
};

export const REBUILD_REQUEST: BuildRequest = {
  title: "Rebuild Vibrancy?",
  actionLabel: "Rebuild & restart",
  input: { restart: true },
  successMessage: "Rebuilt the Vibrancy copy",
};

/** The one build the Build tab offers: a first build on stock Paseo, else a newer Paseo, else a rebuild of this copy. */
export function buildAction(status: VibrancyStatus | null): { request: BuildRequest; primary: boolean } {
  if (status === null) {
    return { request: REBUILD_REQUEST, primary: false };
  }
  const pending = pendingUpdate(status);
  if (!status.runningVibrancyBuild) {
    return {
      request: {
        title: "Build Vibrancy?",
        actionLabel: "Build & restart",
        input: pending?.kind === "release" ? { version: pending.version, restart: true } : { restart: true },
        successMessage: "Built the Vibrancy copy",
      },
      primary: true,
    };
  }
  if (pending?.kind === "release") {
    return {
      request: {
        title: `Update to Paseo ${pending.version}?`,
        actionLabel: `Update to v${pending.version}`,
        input: { version: pending.version, restart: true },
        successMessage: `Updated to ${pending.version}`,
      },
      primary: true,
    };
  }
  return { request: REBUILD_REQUEST, primary: pending !== null };
}

/** What the Updates row says about this build. */
export function updatesHint(status: VibrancyStatus | null): string {
  if (status === null) {
    return "Not checked yet";
  }
  const pending = pendingUpdate(status);
  if (pending?.kind === "release") {
    return `v${pending.version} is available`;
  }
  if (pending?.kind === "rebuild") {
    return "Your changes need a rebuild";
  }
  return status.latest === null ? "Not checked yet" : "Up to date";
}

/** Each patch in a build report is one `ok` or `MISSED` line; indented lines are notes on the one above. */
export function reportSummary(lines: readonly string[]): { hint: string; missed: number } {
  const patches = lines.filter((line) => /^(ok|MISSED)\s/.test(line));
  const missed = patches.filter((line) => line.startsWith("MISSED")).length;
  const noun = (count: number) => (count === 1 ? "patch" : "patches");
  return {
    missed,
    hint: missed > 0 ? `${missed} of ${patches.length} ${noun(patches.length)} missed` : `${patches.length} ${noun(patches.length)} applied`,
  };
}

type Progress = NonNullable<VibrancyStatus["progress"]>;

export const stepLabel = (progress: Progress): string =>
  progress.step === "restart" ? "Restarting Paseo" : BUILD_STEPS.find((step) => step.id === progress.step)!.label;

/** The Terminal tab's apply row: whether a rebuild would change anything, or how far the one running has got. */
export function applyHint(status: VibrancyStatus | null, building: boolean): string {
  if (building) {
    return status?.progress ? `${stepLabel(status.progress)} ${Math.round(status.progress.fraction * 100)}%` : "Building";
  }
  return status?.runningVibrancyBuild && !status.fingerprintMatches ? "Your changes show after a rebuild" : "Nothing to apply";
}
