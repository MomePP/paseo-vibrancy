import { test } from "node:test";
import assert from "node:assert/strict";

import { lastSettings, loadSettings, rememberEdit, rememberWidth, rememberedWidth, saveSettings } from "../client/host-state.ts";
import { TERMINAL_DEFAULTS, VIBRANCY_DEFAULTS } from "../shared/vibrancy.ts";
import type { VibrancySettings } from "../shared/vibrancy.ts";

const settings = (blurRadius: number): VibrancySettings =>
  ({ ...VIBRANCY_DEFAULTS, blurRadius, terminal: { ...TERMINAL_DEFAULTS }, plugins: {} }) as unknown as VibrancySettings;

/** A server that keeps what the last finished save sent, finishing each save when told to. */
function fakeServer(initial: VibrancySettings) {
  let stored = initial;
  const finishers: (() => void)[] = [];
  return {
    read: async () => stored,
    send: (next: VibrancySettings) =>
      new Promise<VibrancySettings>((resolve) => {
        finishers.push(() => {
          stored = next;
          resolve(next);
        });
      }),
    finishNext: () => finishers.shift()!(),
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("a new mount waits for the save in flight before it reads settings", async () => {
  const server = fakeServer(settings(10));
  let reads = 0;
  const saving = saveSettings("save-first", settings(40), server.send);
  const loading = loadSettings("save-first", () => (reads += 1, server.read()));
  await tick();
  assert.equal(reads, 0, "read before the save landed would return the older value");
  server.finishNext();
  await saving;
  assert.equal((await loading).blurRadius, 40);
  assert.equal(reads, 1);
});

test("saves reach the server in the order they were made", async () => {
  const server = fakeServer(settings(0));
  const first = saveSettings("ordered", settings(1), server.send);
  const second = saveSettings("ordered", settings(2), server.send);
  await tick();
  server.finishNext();
  await first;
  await tick();
  server.finishNext();
  await second;
  assert.equal((await server.read()).blurRadius, 2);
});

test("a failed save does not hold up the next read, and rejects only for its own caller", async () => {
  const failing = saveSettings("failed", settings(5), () => Promise.reject(new Error("offline")));
  await assert.rejects(failing, /offline/);
  assert.equal((await loadSettings("failed", async () => settings(7))).blurRadius, 7);
});

test("an edit made while settings are being read wins over what was read", async () => {
  const loading = loadSettings("edited", async () => {
    rememberEdit("edited", settings(33));
    return settings(10);
  });
  assert.equal((await loading).blurRadius, 33);
  assert.equal(lastSettings("edited")?.blurRadius, 33);
});

test("an edit made while the last save is still landing wins over what was read", async () => {
  const server = fakeServer(settings(10));
  rememberEdit("waiting", settings(40));
  const saving = saveSettings("waiting", settings(40), server.send);
  const loading = loadSettings("waiting", server.read);
  await tick();
  rememberEdit("waiting", settings(55));
  server.finishNext();
  await saving;
  assert.equal((await loading).blurRadius, 55);
});

test("a read with no edit in between is what the next mount starts from", async () => {
  assert.equal(lastSettings("fresh"), null);
  await loadSettings("fresh", async () => settings(12));
  assert.equal(lastSettings("fresh")?.blurRadius, 12);
});

test("the measured width is remembered across mounts", () => {
  rememberWidth(1200);
  assert.equal(rememberedWidth(), 1200);
});
