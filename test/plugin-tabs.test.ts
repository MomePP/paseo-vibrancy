import { test } from "node:test";
import assert from "node:assert/strict";

import { createPluginTabs, shownPlugins } from "../client/plugin-tabs.ts";
import type { PluginId } from "../shared/plugin-looks.ts";

/** Records which screens are registered, in the order Paseo would draw their tabs. */
function fakeRegistry(read: () => Promise<unknown>) {
  const shown: PluginId[] = [];
  const log: string[] = [];
  const tabs = createPluginTabs({
    read,
    add: (id) => {
      shown.push(id);
      log.push(`+${id}`);
      return () => {
        shown.splice(shown.indexOf(id), 1);
        log.push(`-${id}`);
      };
    },
  });
  return { tabs, shown, log };
}

test("a plugin's screen shows when it is installed and not switched off", () => {
  assert.deepEqual(shownPlugins({ genui: {}, "better-paseo": { enabled: true } }), ["better-paseo", "genui"]);
  assert.deepEqual(shownPlugins({ genui: { enabled: false }, "better-paseo": {} }), ["better-paseo"]);
  assert.deepEqual(shownPlugins({ "other-plugin": {} }), [], "neither is installed");
  assert.deepEqual(shownPlugins({}), []);
});

test("a config with no plugin record shows both screens", () => {
  assert.deepEqual(shownPlugins(undefined), ["better-paseo", "genui"]);
  assert.deepEqual(shownPlugins(null), ["better-paseo", "genui"]);
});

test("a failed config read shows both screens", async () => {
  const { tabs, shown } = fakeRegistry(() => Promise.reject(new Error("offline")));
  await tabs.sync();
  assert.deepEqual(shown, ["better-paseo", "genui"]);
});

test("a later check adds or removes only what changed", async () => {
  let installed: unknown = { genui: {} };
  const { tabs, shown, log } = fakeRegistry(async () => installed);
  await tabs.sync();
  assert.deepEqual(shown, ["genui"]);

  installed = { genui: {}, "better-paseo": {} };
  await tabs.sync();
  assert.deepEqual(shown, ["better-paseo", "genui"], "better-paseo stays ahead of genui");

  log.length = 0;
  await tabs.sync();
  assert.deepEqual(log, [], "nothing changed, nothing touched");

  installed = { "better-paseo": {} };
  await tabs.sync();
  assert.deepEqual(shown, ["better-paseo"]);
});

test("the screen the user is on is not re-registered to fix the order", async () => {
  let installed: unknown = { genui: {} };
  const { tabs, shown, log } = fakeRegistry(async () => installed);
  await tabs.sync();
  installed = { genui: {}, "better-paseo": {} };
  log.length = 0;
  await tabs.sync("genui");
  assert.deepEqual(log, ["+better-paseo"], "genui stays registered while it is open");

  log.length = 0;
  await tabs.sync("better-paseo");
  assert.deepEqual(shown, ["better-paseo", "genui"], "put in order once the user is elsewhere");
});

test("a plugin that goes leaves the other's screen alone", async () => {
  let installed: unknown = { genui: {}, "better-paseo": {} };
  const { tabs, log } = fakeRegistry(async () => installed);
  await tabs.sync();
  installed = { genui: {} };
  log.length = 0;
  await tabs.sync();
  assert.deepEqual(log, ["-better-paseo"]);
});

test("the screen the user is on goes when its plugin does", async () => {
  let installed: unknown = { genui: {}, "better-paseo": {} };
  const { tabs, shown } = fakeRegistry(async () => installed);
  await tabs.sync();
  installed = { "better-paseo": {} };
  await tabs.sync("genui");
  assert.deepEqual(shown, ["better-paseo"]);
});

test("cleanup while a check is in flight registers nothing and removes what was shown", async () => {
  let release!: (value: unknown) => void;
  const { tabs, shown } = fakeRegistry(() => new Promise((resolve) => (release = resolve)));
  const checking = tabs.sync();
  tabs.dispose();
  release({ genui: {} });
  await checking;
  assert.deepEqual(shown, []);

  const second = fakeRegistry(async () => ({ genui: {} }));
  await second.tabs.sync();
  assert.deepEqual(second.shown, ["genui"]);
  second.tabs.dispose();
  assert.deepEqual(second.shown, []);
});

test("only the newest of overlapping checks applies", async () => {
  const releases: ((value: unknown) => void)[] = [];
  const { tabs, shown } = fakeRegistry(() => new Promise((resolve) => releases.push(resolve)));
  const older = tabs.sync();
  const newer = tabs.sync();
  releases[1]!({ "better-paseo": {} });
  await newer;
  releases[0]!({ genui: {} });
  await older;
  assert.deepEqual(shown, ["better-paseo"]);
});
