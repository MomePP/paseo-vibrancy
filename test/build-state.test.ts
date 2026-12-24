import { test } from "node:test";
import assert from "node:assert/strict";

import { buildAction } from "../client/build-state.ts";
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
});
