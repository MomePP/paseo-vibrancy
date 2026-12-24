import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

import { nativeUpdatePort } from "../client/native-update.ts";
import type { NoticeClient } from "../client/update-notice.ts";
import { patchRenderer } from "../server/patch-renderer.ts";
import { UPDATE_BRIDGE_PREFIX } from "../server/renderer-patches.ts";
import { BUILD_STEPS } from "../shared/build-progress.ts";
import type { VibrancyStatus } from "../shared/rpc.ts";
import { UPDATE_BRIDGE_GLOBAL } from "../shared/update-bridge.ts";
import type { UpdateBridge, UpdateCheckResult, UpdatePort } from "../shared/update-bridge.ts";

const TERM = {
  fontSize: 13.5,
  lineHeight: 1.1,
  padding: "0",
  cursorStyle: "bar",
  fontFamily: null,
  fontWeight: 400,
  fontWeightBold: 600,
  ansi: "paseo",
} as const;

const release = (version: string) => ({ version, zipUrl: "", size: 0, algorithm: "sha512" as const, digest: "" });

const IDLE: VibrancyStatus = {
  platform: "darwin",
  device: "",
  runningVersion: "0.22.3",
  runningVibrancyBuild: true,
  builtFrom: "0.22.3",
  fingerprintMatches: true,
  nextFingerprint: "2542ef67e292",
  ghostty: {},
  latest: null,
  lastReport: [],
  lastError: null,
  building: false,
  progress: null,
};

const RESTARTING = { progress: { step: "restart", fraction: 1, detail: null } } as const;

/** A host that answers status with each of `statuses` in turn, then keeps repeating the last. */
function host(statuses: VibrancyStatus[], options: { queued?: { ok: boolean; error: string | null }; checkError?: string } = {}) {
  const builds: unknown[] = [];
  const calls: string[] = [];
  const client = {
    rpc: async (contract: { name: string }, input: unknown) => {
      calls.push(contract.name);
      if (contract.name === "vibrancy.status") return statuses.length > 1 ? statuses.shift() : statuses[0];
      if (contract.name === "vibrancy.build") {
        builds.push(input);
        return { report: [], ...(options.queued ?? { ok: true, error: null }) };
      }
      return { release: null, error: options.checkError ?? null };
    },
  } as unknown as Pick<NoticeClient, "rpc">;
  return { port: nativeUpdatePort(client, 0), builds, calls };
}

test("a newer Paseo release is offered, and installing builds that version", async () => {
  const update = { ...IDLE, ...RESTARTING, latest: release("0.22.4"), fingerprintMatches: false };
  const { port, builds } = host([update]);
  const result = await port.check({ intent: "automatic" });
  assert.deepEqual([result.hasUpdate, result.readyToInstall, result.latestVersion], [true, true, "0.22.4"]);
  assert.equal((await port.install(() => {})).installed, true);
  assert.deepEqual(builds, [{ version: "0.22.4", restart: true }]);
});

test("a stale build is offered as ready to install under the new build's id, and installing rebuilds the running version", async () => {
  const { port, builds } = host([{ ...IDLE, latest: release("0.22.3"), fingerprintMatches: false }]);
  const result = await port.check({ intent: "automatic" });
  assert.deepEqual([result.hasUpdate, result.readyToInstall], [true, true]);
  assert.equal(result.latestVersion, "0.22.3 (Vibrancy 2542ef6)");
  await port.install(() => {});
  assert.deepEqual(builds, [{ restart: true }]);
});

test("an up-to-date copy offers nothing; only a manual check asks GitHub, and reports its failure", async () => {
  const { port, calls } = host([IDLE], { checkError: "GitHub is down" });
  const automatic = await port.check({ intent: "automatic" });
  assert.deepEqual([automatic.hasUpdate, automatic.errorMessage], [false, null]);
  assert.ok(!calls.includes("vibrancy.check-update"));
  assert.equal((await port.check({ intent: "manual" })).errorMessage, "GitHub is down");
});

test("install reports the download from 0 to 100, then no percentage for the steps after it", async () => {
  const total = BUILD_STEPS.reduce((sum, step) => sum + step.weight, 0);
  const building = (step: "download" | "patch", fraction: number): VibrancyStatus => ({
    ...IDLE,
    latest: release("0.22.4"),
    // A failure left by the previous build, until this one settles.
    lastError: "old failure",
    building: true,
    progress: { step, fraction, detail: null },
  });
  const { port } = host([
    { ...IDLE, latest: release("0.22.4") },
    building("download", 10 / total),
    building("download", 20 / total),
    building("patch", 0.9),
    { ...IDLE, ...RESTARTING },
  ]);
  const seen: Array<number | null> = [];
  assert.equal((await port.install((p) => seen.push(p && Math.round(p.percent)))).installed, true);
  assert.deepEqual(seen, [50, 100, null]);
});

test("a build that fails or is refused comes back as an error for Paseo's card", async () => {
  const failed = host([{ ...IDLE, lastError: "sha512 mismatch" }]);
  assert.deepEqual(await failed.port.install(() => {}), {
    installed: false,
    version: null,
    message: "sha512 mismatch",
    errorMessage: "sha512 mismatch",
  });
  // The plugin's server restarted mid-build and knows nothing of it.
  assert.match((await host([IDLE]).port.install(() => {})).errorMessage!, /stopped before it finished/);
  const refused = host([IDLE], { queued: { ok: false, error: "build already running" } });
  assert.equal((await refused.port.install(() => {})).errorMessage, "build already running");
});

// Paseo 0.22.3 and 0.22.4, with the module's surroundings stubbed below.
const UPDATER_SOURCE =
  'function c(){return n||(n=(0,r(d[1]).createDesktopAppUpdater)({port:{checkDesktopAppUpdate:r(d[2]).checkDesktopAppUpdate,installDesktopAppUpdate:r(d[2]).installDesktopAppUpdate},now:()=>Date.now(),reportInstallError:t=>{s?.(t)}})),n}';

const UPDATE: UpdateCheckResult = {
  hasUpdate: true,
  readyToInstall: false,
  downloading: false,
  currentVersion: "0.22.3",
  latestVersion: "0.22.4",
  body: null,
  date: null,
  errorMessage: null,
};

/** The patched module's updater, with Paseo's `createDesktopAppUpdater` recording progress and handing back its port. */
function patchedUpdater(setTimeoutStub: (run: () => void, ms: number) => void = () => {}) {
  const { src, notes } = patchRenderer(UPDATER_SOURCE, TERM);
  assert.ok(notes.includes("ok      native update card (1x)"), notes.join("\n"));
  const progress: unknown[] = [];
  const context = vm.createContext({
    progress,
    setTimeout: setTimeoutStub,
    n: null,
    d: [0, 1, 2],
    r: () => ({
      createDesktopAppUpdater: ({ port }: { port: unknown }) => ({ port, setDownloadProgress: (p: unknown) => progress.push(p) }),
      checkDesktopAppUpdate: () => assert.fail("asked for stock Paseo"),
      installDesktopAppUpdate: () => assert.fail("installed stock Paseo"),
    }),
  });
  vm.runInContext(src, context);
  type Port = { checkDesktopAppUpdate(o: { intent: string }): Promise<UpdateCheckResult>; installDesktopAppUpdate(): Promise<{ installed: boolean; errorMessage?: string }> };
  const port = vm.runInContext("c().port", context) as Port;
  return { port, progress, bridge: vm.runInContext(UPDATE_BRIDGE_GLOBAL, context) as UpdateBridge };
}

const fakePort = (overrides: Partial<UpdatePort> = {}): UpdatePort => ({
  check: async () => UPDATE,
  install: async () => ({ installed: true, version: "0.22.4", message: "" }),
  ...overrides,
});

test("Paseo's updater asks the plugin, holding a check made before the plugin loads", async () => {
  const { port, bridge } = patchedUpdater();
  const early = port.checkDesktopAppUpdate({ intent: "automatic" });
  bridge.connect(fakePort());
  assert.equal(await early, UPDATE);
  assert.equal(await port.checkDesktopAppUpdate({ intent: "manual" }), UPDATE);
});

test("install progress reaches Paseo's own progress bar", async () => {
  const { port, bridge, progress } = patchedUpdater();
  const half = { version: "0.22.4", percent: 50, transferred: 0, total: 0, bytesPerSecond: 0 };
  bridge.connect(fakePort({ install: async (onProgress) => (onProgress(half), { installed: true, version: null, message: "" }) }));
  await port.installDesktopAppUpdate();
  assert.deepEqual(progress, [half]);
});

test("with the plugin not running, a check and an install say so instead of falling back to stock Paseo", async () => {
  const waits: number[] = [];
  const { port, bridge } = patchedUpdater((run, ms) => {
    waits.push(ms);
    run();
  });
  const disconnect = bridge.connect(fakePort());
  disconnect();
  const result = await port.checkDesktopAppUpdate({ intent: "manual" });
  assert.equal(result.hasUpdate, false);
  assert.match(result.errorMessage!, /paseo-vibrancy plugin, which is not connected/);
  assert.deepEqual(waits, [5000]);
  assert.match((await port.installDesktopAppUpdate()).errorMessage!, /not connected/);
});

test("a reloaded plugin's port stays connected when the old one disconnects after it", async () => {
  const { port, bridge } = patchedUpdater();
  const disconnectOld = bridge.connect(fakePort({ check: async () => assert.fail("asked the old port") }));
  bridge.connect(fakePort());
  disconnectOld();
  assert.equal(await port.checkDesktopAppUpdate({ intent: "automatic" }), UPDATE);
});

test("a renderer without the updater gets no bridge, so the client keeps its sidebar notice", () => {
  const { src, notes } = patchRenderer("var x=1;", TERM);
  assert.ok(notes.some((note) => note.startsWith("MISSED  native update card")));
  assert.ok(!src.includes(UPDATE_BRIDGE_PREFIX));
});
