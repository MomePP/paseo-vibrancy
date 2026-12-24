import { test } from "node:test";
import assert from "node:assert/strict";

import { applyHint, buildAction, reportSummary, updatesHint } from "../client/build-state.ts";
import type { VibrancyStatus } from "../shared/rpc.ts";

function status(overrides: Partial<VibrancyStatus>): VibrancyStatus {
  return {
    platform: "darwin",
    device: "",
    runningVersion: "0.22.3",
    runningVibrancyBuild: true,
    builtFrom: "0.22.3",
    fingerprintMatches: true,
    nextFingerprint: "",
    ghostty: {},
    latest: null,
    lastReport: [],
    lastError: null,
    building: false,
    progress: null,
    ...overrides,
  };
}

const release = (version: string) => ({ version, zipUrl: "", size: 0, algorithm: "sha512" as const, digest: "" });

test("a newer release is the primary action and names the version", () => {
  const { request, primary } = buildAction(status({ latest: release("0.22.4") }));
  assert.equal(request.title, "Update to Paseo 0.22.4?");
  assert.equal(request.actionLabel, "Update to v0.22.4");
  assert.deepEqual(request.input, { version: "0.22.4", restart: true });
  assert.equal(primary, true);
});

test("a Vibrancy build that is behind its settings is rebuilt, as the primary action", () => {
  const { request, primary } = buildAction(status({ fingerprintMatches: false }));
  assert.equal(request.title, "Rebuild Vibrancy?");
  assert.equal(request.actionLabel, "Rebuild & restart");
  assert.deepEqual(request.input, { restart: true });
  assert.equal(primary, true);
});

test("a current Vibrancy build can still be rebuilt, but not as the primary action", () => {
  const { request, primary } = buildAction(status({ latest: release("0.22.3") }));
  assert.equal(request.title, "Rebuild Vibrancy?");
  assert.equal(primary, false);
});

test("stock Paseo gets a first build as the primary action", () => {
  const { request, primary } = buildAction(status({ runningVibrancyBuild: false }));
  assert.equal(request.title, "Build Vibrancy?");
  assert.equal(request.actionLabel, "Build & restart");
  assert.equal(primary, true);
  const newer = buildAction(status({ runningVibrancyBuild: false, latest: release("0.22.4") })).request;
  assert.equal(newer.actionLabel, "Build & restart");
  assert.deepEqual(newer.input, { version: "0.22.4", restart: true });
});

test("the Updates row says what is waiting", () => {
  assert.equal(updatesHint(null), "Not checked yet");
  assert.equal(updatesHint(status({})), "Not checked yet");
  assert.equal(updatesHint(status({ latest: release("0.22.3") })), "Up to date");
  assert.equal(updatesHint(status({ latest: release("0.22.4") })), "v0.22.4 is available");
  assert.equal(updatesHint(status({ fingerprintMatches: false })), "Your changes need a rebuild");
  assert.equal(updatesHint(status({ latest: release("0.22.4"), fingerprintMatches: false })), "v0.22.4 is available");
});

test("a build report counts patches, not the notes under them", () => {
  const lines = [
    "ok      window wash (1x)",
    "        ghostty cursor-style 'x' is not supported by xterm, using the saved setting",
    "ok      stock updater off",
    "MISSED  glass floating surfaces: no </head> to inject before",
  ];
  assert.deepEqual(reportSummary(lines), { hint: "1 of 3 patches missed", missed: 1 });
  assert.deepEqual(reportSummary(lines.slice(0, 3)), { hint: "2 patches applied", missed: 0 });
  assert.deepEqual(reportSummary(["ok      one (1x)"]), { hint: "1 patch applied", missed: 0 });
});

test("the Terminal tab's apply row says whether a rebuild would change anything, or how far one has got", () => {
  assert.equal(applyHint(status({}), false), "Nothing to apply");
  assert.equal(applyHint(null, false), "Nothing to apply");
  assert.equal(applyHint(status({ fingerprintMatches: false }), false), "Your changes show after a rebuild");
  assert.equal(applyHint(status({ runningVibrancyBuild: false, fingerprintMatches: false }), false), "Nothing to apply", "stock Paseo has no build to apply to");
  const progress = { step: "patch" as const, fraction: 0.5, detail: null };
  assert.equal(applyHint(status({ building: true, progress }), true), "Patching 50%");
  assert.equal(applyHint(status({ building: true, progress: { ...progress, step: "restart" } }), true), "Restarting Paseo 50%");
  assert.equal(applyHint(status({ building: true }), true), "Building");
});
