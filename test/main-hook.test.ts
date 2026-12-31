import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import * as nodeCrypto from "node:crypto";
import { tmpdir } from "node:os";
import { join, dirname, basename } from "node:path";
import vm from "node:vm";

import { readDeviceToken } from "../server/device.ts";
import { PV_JS } from "../server/main-hook.ts";
import { DEVICE_ATTRIBUTE, PLUGIN_IDS, partAttribute, partSpecs, pluginAttribute } from "../shared/plugin-looks.ts";
import type { HostPlatform } from "../shared/platform.ts";

type Listener = (...args: unknown[]) => void;

interface FakeWebContents extends EventEmitter {
  scripts: string[];
  executeJavaScript: (script: string) => Promise<unknown>;
}

interface FakeWindow {
  setVibrancy: (material: string | null) => void;
  setBackgroundMaterial: (material: string) => void;
  setBackgroundColor: (color: string) => void;
  getNativeWindowHandle: () => Buffer;
  fullScreen: boolean;
  isFullScreen: () => boolean;
  setFullScreen: (fullScreen: boolean) => void;
  vibrancyCalls: Array<string | null>;
  materialCalls: string[];
  backgroundColors: string[];
  on: (event: string, listener: Listener) => void;
  fireShow: () => void;
  webContents: FakeWebContents;
}

interface BlurCall {
  handle: Buffer;
  radius: number;
}

interface Sandbox {
  windows: FakeWindow[];
  blurCalls: BlurCall[];
  dlopened: boolean;
  createdListeners: Listener[];
  module: { exports: unknown };
  fireBrowserWindowCreated: (win: FakeWindow) => void;
  /** Options of every `dialog.showMessageBox` call, in order. */
  dialogs: Array<{ message: string; buttons: string[]; cancelId: number }>;
  /** The button index the next message box resolves with. */
  dialogResponse: number;
  fireWebContentsCreated: (contents: { getType: () => string; session: EventEmitter }) => void;
  glassVariants: number[];
  glassSupported: boolean;
  nativeTheme: { shouldUseDarkColors: boolean; themeSource?: string };
  /** Paseo's electron-updater singleton; its stock check finds an update. */
  autoUpdater: { checkForUpdates: () => Promise<unknown> };
}

function makeWebContents(): FakeWebContents {
  const scripts: string[] = [];
  return Object.assign(new EventEmitter(), {
    scripts,
    executeJavaScript: (script: string) => {
      scripts.push(script);
      return Promise.resolve(undefined);
    },
  });
}

function makeWindow(): FakeWindow {
  const showListeners: Listener[] = [];
  const fullScreenListeners: Listener[] = [];
  const win: FakeWindow = {
    webContents: makeWebContents(),
    vibrancyCalls: [],
    materialCalls: [],
    backgroundColors: [],
    setVibrancy: (material) => win.vibrancyCalls.push(material),
    // Electron resets the window colour: white for "none", transparent for a material.
    setBackgroundMaterial: (material) => {
      win.materialCalls.push(material);
      win.backgroundColors.push(material === "none" ? "#FFFFFF" : "#00000000");
    },
    setBackgroundColor: (color) => win.backgroundColors.push(color),
    getNativeWindowHandle: () => Buffer.alloc(8),
    fullScreen: false,
    isFullScreen: () => win.fullScreen,
    on: (event, listener) => {
      if (event === "show") {
        showListeners.push(listener);
      }
      if (event.endsWith("-full-screen")) {
        fullScreenListeners.push(listener);
      }
    },
    setFullScreen: (fullScreen) => {
      win.fullScreen = fullScreen;
      for (const listener of fullScreenListeners) {
        listener();
      }
    },
    fireShow: () => {
      for (const listener of showListeners) {
        listener();
      }
    },
  };
  return win;
}

/** A settings dir that closes PV_JS's watchers before removing it: an open watcher on Windows keeps the test process alive. */
function settingsDir(t: { after: (fn: () => void) => void }): { dir: string; watchers: FSWatcher[] } {
  const dir = mkdtempSync(join(tmpdir(), "vibrancy-pv-"));
  const watchers: FSWatcher[] = [];
  t.after(() => {
    for (const watcher of watchers) {
      watcher.close();
    }
    rmSync(dir, { recursive: true, force: true });
  });
  return { dir, watchers };
}

// Evaluates PV_JS in a fresh vm context against a real settings directory
// (real fs + real fs.watch) with fake electron/process.dlopen, as `platform`.
function loadPvJs(
  userDataDir: string,
  watchers: FSWatcher[],
  platform: HostPlatform = "darwin",
): Sandbox {
  const windows: FakeWindow[] = [];
  const blurCalls: BlurCall[] = [];
  const createdListeners: Listener[] = [];
  const webContentsListeners: Listener[] = [];

  const autoUpdater = { checkForUpdates: (): Promise<unknown> => Promise.resolve({ isUpdateAvailable: true }) };

  const fakeElectron = {
    app: {
      getPath: (_name: string) => userDataDir,
      getAppPath: () => "/Paseo/app.asar",
      on: (event: string, listener: Listener) => {
        if (event === "browser-window-created") {
          createdListeners.push(listener);
        } else if (event === "web-contents-created") {
          webContentsListeners.push(listener);
        }
      },
    },
    BrowserWindow: {
      getAllWindows: () => windows,
      getFocusedWindow: () => windows[0] ?? null,
    },
    dialog: {
      showMessageBox: (...args: unknown[]) => {
        sandbox.dialogs.push(args.at(-1) as Sandbox["dialogs"][number]);
        return Promise.resolve({ response: sandbox.dialogResponse });
      },
    },
    nativeTheme: { shouldUseDarkColors: true } as Sandbox["nativeTheme"],
  };

  const trackedWatch = ((...args: Parameters<typeof watch>) => {
    const watcher = watch(...args);
    watchers.push(watcher);
    return watcher;
  }) as typeof watch;

  const fakeRequire = (name: string) => {
    if (name === "electron") return fakeElectron;
    if (name === "fs") return { readFileSync, writeFileSync, watch: trackedWatch };
    if (name === "path") return { join, dirname, basename };
    if (name === "crypto") return nodeCrypto;
    if (name === "module") {
      return {
        createRequire: (from: string) => (id: string) => {
          assert.equal(from, join("/Paseo/app.asar", "package.json"));
          assert.equal(id, "electron-updater");
          return { autoUpdater };
        },
      };
    }
    throw new Error(`unexpected require: ${name}`);
  };

  const sandbox: Sandbox = {
    windows,
    blurCalls,
    dlopened: false,
    createdListeners,
    module: { exports: {} },
    fireBrowserWindowCreated: (win) => {
      windows.push(win);
      for (const listener of createdListeners) {
        listener({}, win);
      }
    },
    dialogs: [],
    dialogResponse: 0,
    glassVariants: [],
    glassSupported: true,
    nativeTheme: fakeElectron.nativeTheme,
    autoUpdater,
    fireWebContentsCreated: (contents) => {
      for (const listener of webContentsListeners) {
        listener({}, contents);
      }
    },
  };

  const fakeProcess = {
    platform,
    dlopen: (addonModule: { exports: Record<string, unknown> }, _filename: string) => {
      sandbox.dlopened = true;
      addonModule.exports.setBlur = (handle: Buffer, radius: number) => {
        blurCalls.push({ handle, radius });
      };
      addonModule.exports.setGlass = (_handle: Buffer, variant: number) => {
        sandbox.glassVariants.push(variant);
        return sandbox.glassSupported && variant >= 0;
      };
    },
  };

  const context = vm.createContext({
    module: sandbox.module,
    exports: sandbox.module.exports,
    require: fakeRequire,
    process: fakeProcess,
    __dirname: userDataDir,
    setTimeout,
    clearTimeout,
    console,
  });
  vm.runInContext(PV_JS, context);

  return sandbox;
}

/**
 * Rewrites `payload` to the settings file until `done()` holds or 2 s pass.
 * Real waits (not fake timers): PV_JS's own fs.watch + 50 ms debounce run on
 * the host event loop inside a vm context we don't control the clock of.
 * macOS's FSEvents-backed fs.watch can also miss a write that lands before
 * the watch stream has finished arming, so the write is reissued every
 * 200 ms rather than relying on the very first write landing.
 */
async function writeUntil(settingsFile: string, payload: string, done: () => boolean): Promise<void> {
  const deadline = Date.now() + 2000;
  let lastWriteAt = 0;
  while (!done() && Date.now() < deadline) {
    if (Date.now() - lastWriteAt >= 200) {
      writeFileSync(settingsFile, payload);
      lastWriteAt = Date.now();
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

test("Paseo's own updater finds no update, so stock Paseo cannot replace the copy", async (t) => {
  const { dir, watchers } = settingsDir(t);
  assert.equal(await loadPvJs(dir, watchers).autoUpdater.checkForUpdates(), null);
});

test("applies blur 30 with no material by default (no settings file)", (t) => {
  const { dir, watchers } = settingsDir(t);

  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);

  assert.deepEqual(win.vibrancyCalls, [null]);
  assert.equal(sandbox.blurCalls.at(-1)?.radius, 30);
});

test("re-applies vibrancy when a window emits show (not yet ordered on screen at creation)", (t) => {
  const { dir, watchers } = settingsDir(t);

  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);
  sandbox.blurCalls.length = 0;
  win.vibrancyCalls.length = 0;

  win.fireShow();

  assert.deepEqual(win.vibrancyCalls, [null]);
  assert.equal(sandbox.blurCalls.at(-1)?.radius, 30);
});

test("material switches off blur", (t) => {
  const { dir, watchers } = settingsDir(t);
  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ material: "hud" }));

  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);

  assert.deepEqual(win.vibrancyCalls, ["hud"]);
  assert.equal(sandbox.blurCalls.at(-1)?.radius, 0);
});

test("terminal fields in the settings file are ignored by the main-process hook", (t) => {
  const { dir, watchers } = settingsDir(t);
  writeFileSync(
    join(dir, "paseo-vibrancy.json"),
    JSON.stringify({ material: "hud", terminal: { ansi: "paseo", fontSize: null, paddingLeft: 30 } }),
  );

  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);

  assert.deepEqual(win.vibrancyCalls, ["hud"]);
  assert.equal(sandbox.blurCalls.at(-1)?.radius, 0);
});

test("corrupt settings file falls back to defaults", (t) => {
  const { dir, watchers } = settingsDir(t);
  writeFileSync(join(dir, "paseo-vibrancy.json"), "{nope");

  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);

  assert.deepEqual(win.vibrancyCalls, [null]);
  assert.equal(sandbox.blurCalls.at(-1)?.radius, 30);
});

test("file change re-applies to open windows", async (t) => {
  const { dir, watchers } = settingsDir(t);

  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);

  await writeUntil(join(dir, "paseo-vibrancy.json"), JSON.stringify({ material: "sidebar" }), () => win.vibrancyCalls.at(-1) === "sidebar");

  assert.equal(
    win.vibrancyCalls.at(-1),
    "sidebar",
    `timed out after 2s waiting for the debounced fs.watch re-apply; calls so far: ${JSON.stringify(win.vibrancyCalls)}`,
  );
});

test("appearance: follows the system by default, and a saved mode is set before any window exists", (t) => {
  const { dir, watchers } = settingsDir(t);
  assert.equal(loadPvJs(dir, watchers).nativeTheme.themeSource, "system");

  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ appearance: "dark" }));
  const sandbox = loadPvJs(dir, watchers);
  assert.equal(sandbox.windows.length, 0);
  assert.equal(sandbox.nativeTheme.themeSource, "dark");
});

test("appearance: a settings file change switches the mode live", async (t) => {
  const { dir, watchers } = settingsDir(t);
  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ appearance: "dark" }));
  const sandbox = loadPvJs(dir, watchers);

  await writeUntil(join(dir, "paseo-vibrancy.json"), JSON.stringify({ appearance: "light" }), () => sandbox.nativeTheme.themeSource === "light");

  assert.equal(sandbox.nativeTheme.themeSource, "light");
});

test("macOS: a Liquid Glass material shows that glass variant with no vibrancy and no blur", (t) => {
  const { dir, watchers } = settingsDir(t);
  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ material: "glass-sidebar", blurRadius: 22 }));

  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);

  assert.deepEqual(sandbox.glassVariants, [16]);
  assert.deepEqual(win.vibrancyCalls, [null]);
  assert.equal(sandbox.blurCalls.at(-1)?.radius, 0);
});

test("macOS without NSGlassEffectView: a Liquid Glass material falls back to the blur radius", (t) => {
  const { dir, watchers } = settingsDir(t);
  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ material: "glass-sidebar", blurRadius: 22 }));

  const sandbox = loadPvJs(dir, watchers);
  sandbox.glassSupported = false;
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);

  assert.deepEqual(win.vibrancyCalls, [null]);
  assert.equal(sandbox.blurCalls.at(-1)?.radius, 22);
});

test("macOS: switching from a Liquid Glass material to a vibrancy one removes the glass view", async (t) => {
  const { dir, watchers } = settingsDir(t);
  const settingsFile = join(dir, "paseo-vibrancy.json");
  writeFileSync(settingsFile, JSON.stringify({ material: "glass-sidebar" }));

  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);

  await writeUntil(settingsFile, JSON.stringify({ material: "sidebar" }), () => win.vibrancyCalls.at(-1) === "sidebar");

  assert.equal(win.vibrancyCalls.at(-1), "sidebar", "timed out after 2s waiting for the settings watcher to re-apply");
  assert.equal(sandbox.glassVariants[0], 16);
  assert.equal(sandbox.glassVariants.at(-1), -1);
  assert.equal(sandbox.blurCalls.at(-1)?.radius, 0);
});

function pageAfter(win: FakeWindow, fromScript = 0): { style: Record<string, string>; attributes: Record<string, string>; pageGlobal: Record<string, unknown> } {
  const style: Record<string, string> = {};
  const attributes: Record<string, string> = {};
  const document = {
    documentElement: {
      style: { setProperty: (name: string, value: string) => (style[name] = value) },
      setAttribute: (name: string, value: string) => (attributes[name] = value),
    },
  };
  const pageGlobal: Record<string, unknown> = {};
  for (const script of win.webContents.scripts.slice(fromScript)) {
    new Function("document", "globalThis", script)(document, pageGlobal);
  }
  return { style, attributes, pageGlobal };
}

function rendererState(win: FakeWindow, fromScript = 0): { tint?: string; paneBg?: string; openFilesInNewTab?: unknown } {
  const { style, pageGlobal } = pageAfter(win, fromScript);
  return { tint: style["--paseo-tint"], paneBg: style["--paseo-pane-bg"], openFilesInNewTab: pageGlobal.__paseoOpenFilesInNewTab };
}

test("renderer: each page load gets this device's tint, pane glass and new-tab setting from its own file", (t) => {
  const { dir, watchers } = settingsDir(t);
  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ tint: 0.4, paneGlass: true, openFilesInNewTab: true }));

  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);
  win.webContents.emit("dom-ready");

  assert.deepEqual(rendererState(win), { tint: "0.4", paneBg: "transparent", openFilesInNewTab: true });

  const reloadedFrom = win.webContents.scripts.length;
  win.webContents.emit("dom-ready");
  assert.deepEqual(rendererState(win, reloadedFrom), { tint: "0.4", paneBg: "transparent", openFilesInNewTab: true });
});

test("renderer: every plugin and part gets an attribute on <html>, defaults for a fresh install", (t) => {
  const { dir, watchers } = settingsDir(t);
  const win = makeWindow();
  loadPvJs(dir, watchers).fireBrowserWindowCreated(win);
  win.webContents.emit("dom-ready");

  const { attributes } = pageAfter(win);
  assert.match(readDeviceToken(dir), /^[0-9a-f]{16}$/, "pv.js made the device file");
  const expected: Record<string, string> = { [DEVICE_ATTRIBUTE]: readDeviceToken(dir), "data-pv-top-bar": "fade", "data-pv-sidebar-edge": "line", "data-pv-frost-blur": "on", "data-pv-window-buttons": "system" };
  for (const plugin of PLUGIN_IDS) {
    expected[pluginAttribute(plugin)] = "on";
    for (const part of partSpecs(plugin)) {
      expected[partAttribute(plugin, part.key)] = part.default;
    }
  }
  assert.deepEqual(attributes, expected);
  assert.equal(attributes["data-pv-better-paseo-tools"], "flat");
  assert.equal(attributes["data-pv-genui-card"], "glass");
  assert.equal(attributes["data-pv-genui-callouts"], "stock");
});

test("renderer: the device token is made once per settings directory and kept across loads", (t) => {
  const first = settingsDir(t);
  const other = settingsDir(t);
  const tokenOf = (dir: string, watchers: FSWatcher[]) => {
    const win = makeWindow();
    loadPvJs(dir, watchers).fireBrowserWindowCreated(win);
    win.webContents.emit("dom-ready");
    return pageAfter(win).attributes[DEVICE_ATTRIBUTE];
  };
  const token = tokenOf(first.dir, first.watchers);
  assert.equal(tokenOf(first.dir, first.watchers), token);
  assert.equal(readDeviceToken(first.dir), token);
  assert.notEqual(tokenOf(other.dir, other.watchers), token);
});

test("renderer: a plugin switch and part modes from the file reach the page; a bad value falls back on its own", (t) => {
  const { dir, watchers } = settingsDir(t);
  writeFileSync(
    join(dir, "paseo-vibrancy.json"),
    JSON.stringify({
      plugins: {
        "better-paseo": { enabled: false, parts: { tools: "stock", thoughts: "borderless", menus: "stock" } },
        genui: { enabled: "yes", parts: { card: "borderless", panels: 4 } },
      },
    }),
  );
  const win = makeWindow();
  loadPvJs(dir, watchers).fireBrowserWindowCreated(win);
  win.webContents.emit("dom-ready");

  const { attributes } = pageAfter(win);
  assert.equal(attributes["data-pv-better-paseo"], "off");
  assert.equal(attributes["data-pv-better-paseo-tools"], "stock");
  assert.equal(attributes["data-pv-better-paseo-thoughts"], "flat", "borderless is not a mode for thoughts");
  assert.equal(attributes["data-pv-better-paseo-menus"], "stock");
  assert.equal(attributes["data-pv-genui"], "on", "a non-boolean switch is on");
  assert.equal(attributes["data-pv-genui-card"], "borderless");
  assert.equal(attributes["data-pv-genui-panels"], "glass");
});

test("renderer: changing a part in the file re-applies its attribute to open windows", async (t) => {
  const { dir, watchers } = settingsDir(t);
  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);
  win.webContents.emit("dom-ready");
  assert.equal(pageAfter(win).attributes["data-pv-genui-tables"], "glass");

  await writeUntil(
    join(dir, "paseo-vibrancy.json"),
    JSON.stringify({ plugins: { genui: { enabled: true, parts: { tables: "stock" } } } }),
    () => pageAfter(win).attributes["data-pv-genui-tables"] === "stock",
  );
  assert.equal(pageAfter(win).attributes["data-pv-genui-tables"], "stock", "timed out after 2s waiting for the settings watcher");
});

test("renderer: the top bar follows the file in open windows; an unknown one is the fade", async (t) => {
  const { dir, watchers } = settingsDir(t);
  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ topBar: "stripes" }));
  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);
  win.webContents.emit("dom-ready");
  assert.equal(pageAfter(win).attributes["data-pv-top-bar"], "fade");

  await writeUntil(join(dir, "paseo-vibrancy.json"), JSON.stringify({ topBar: "card" }), () => pageAfter(win).attributes["data-pv-top-bar"] === "card");
  assert.equal(pageAfter(win).attributes["data-pv-top-bar"], "card", "timed out after 2s waiting for the settings watcher");
});

test("renderer: the sidebar edge follows the file in open windows; an unknown one is the line", async (t) => {
  const { dir, watchers } = settingsDir(t);
  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ sidebarEdge: "stripes" }));
  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);
  win.webContents.emit("dom-ready");
  assert.equal(pageAfter(win).attributes["data-pv-sidebar-edge"], "line");

  await writeUntil(join(dir, "paseo-vibrancy.json"), JSON.stringify({ sidebarEdge: "shade" }), () => pageAfter(win).attributes["data-pv-sidebar-edge"] === "shade");
  assert.equal(pageAfter(win).attributes["data-pv-sidebar-edge"], "shade", "timed out after 2s waiting for the settings watcher");
});

test("renderer: the blur inside the window follows the file in open windows; anything but false is on", async (t) => {
  const { dir, watchers } = settingsDir(t);
  const file = join(dir, "paseo-vibrancy.json");
  writeFileSync(file, JSON.stringify({ frostBlur: "off" }));
  const win = makeWindow();
  loadPvJs(dir, watchers).fireBrowserWindowCreated(win);
  win.webContents.emit("dom-ready");
  assert.equal(pageAfter(win).attributes["data-pv-frost-blur"], "on");

  await writeUntil(file, JSON.stringify({ frostBlur: false }), () => pageAfter(win).attributes["data-pv-frost-blur"] === "off");
  assert.equal(pageAfter(win).attributes["data-pv-frost-blur"], "off", "timed out after 2s waiting for the settings watcher");
});

test("macOS: the card top bar drops the window buttons, and any other puts them back where Paseo last set them", async (t) => {
  const { dir, watchers } = settingsDir(t);
  const file = join(dir, "paseo-vibrancy.json");
  writeFileSync(file, JSON.stringify({ topBar: "card" }));
  const sandbox = loadPvJs(dir, watchers);
  let buttons = { x: 16, y: 14 };
  const win = Object.assign(makeWindow(), {
    getWindowButtonPosition: () => buttons,
    setWindowButtonPosition: (position: { x: number; y: number }) => {
      buttons = position;
    },
  });
  sandbox.fireBrowserWindowCreated(win);
  assert.deepEqual({ ...buttons }, { x: 16, y: 20 });

  win.setWindowButtonPosition({ x: 16, y: 10 });
  assert.deepEqual({ ...buttons }, { x: 16, y: 16 });

  await writeUntil(file, JSON.stringify({ topBar: "fade" }), () => buttons.y === 10);
  assert.deepEqual({ ...buttons }, { x: 16, y: 10 });
});

test("renderer: pane glass off uses the surface1 token; no settings file gives the defaults", (t) => {
  const { dir, watchers } = settingsDir(t);
  const empty = settingsDir(t);
  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ tint: 0.2, paneGlass: false }));

  const opaque = makeWindow();
  loadPvJs(dir, watchers).fireBrowserWindowCreated(opaque);
  opaque.webContents.emit("dom-ready");
  const fresh = makeWindow();
  loadPvJs(empty.dir, empty.watchers).fireBrowserWindowCreated(fresh);
  fresh.webContents.emit("dom-ready");

  assert.deepEqual(rendererState(opaque), { tint: "0.2", paneBg: "var(--colors-surface1)", openFilesInNewTab: false });
  assert.deepEqual(rendererState(fresh), { tint: "0.85", paneBg: "transparent", openFilesInNewTab: false });
});

test("renderer: a settings file change re-applies to open windows", async (t) => {
  const { dir, watchers } = settingsDir(t);

  const sandbox = loadPvJs(dir, watchers);
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);
  win.webContents.emit("dom-ready");
  const changed = { tint: "0.3", paneBg: "var(--colors-surface1)", openFilesInNewTab: true };

  await writeUntil(
    join(dir, "paseo-vibrancy.json"),
    JSON.stringify({ tint: 0.3, paneGlass: false, openFilesInNewTab: true }),
    () => rendererState(win).tint === changed.tint,
  );

  assert.deepEqual(rendererState(win), changed, "timed out after 2s waiting for the settings watcher to re-apply to the page");
});

test("macOS: the window is transparent so the material shows through", (t) => {
  const { dir, watchers } = settingsDir(t);

  const sandbox = loadPvJs(dir, watchers);
  assert.equal(sandbox.module.exports, true);
});

test("Windows: acrylic background material by default, on creation and again on show, with no blur addon", (t) => {
  const { dir, watchers } = settingsDir(t);

  const sandbox = loadPvJs(dir, watchers, "win32");
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);
  win.fireShow();

  assert.deepEqual(win.materialCalls, ["acrylic", "acrylic"]);
  assert.deepEqual(win.vibrancyCalls, []);
  assert.equal(sandbox.dlopened, false);
  assert.equal(sandbox.module.exports, false, "a transparent window loses WS_THICKFRAME: no snap, edge resize or rounded corners");
});

test("Windows: a saved Windows material applies; a macOS-only one falls back to acrylic", (t) => {
  const { dir, watchers } = settingsDir(t);
  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ material: "mica" }));
  const micaWin = makeWindow();
  loadPvJs(dir, watchers, "win32").fireBrowserWindowCreated(micaWin);

  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ material: "sidebar" }));
  const macWin = makeWindow();
  loadPvJs(dir, watchers, "win32").fireBrowserWindowCreated(macWin);

  assert.deepEqual(micaWin.materialCalls, ["mica"]);
  assert.deepEqual(macWin.materialCalls, ["acrylic"]);
});

test("Windows: none turns the backdrop off and shows Paseo's own colours, not Electron's white", (t) => {
  const { dir, watchers } = settingsDir(t);
  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ material: "none", tint: 0.1 }));
  const noneWin = makeWindow();
  loadPvJs(dir, watchers, "win32").fireBrowserWindowCreated(noneWin);
  noneWin.webContents.emit("dom-ready");

  writeFileSync(join(dir, "paseo-vibrancy.json"), JSON.stringify({ material: "mica", tint: 0.1 }));
  const micaWin = makeWindow();
  loadPvJs(dir, watchers, "win32").fireBrowserWindowCreated(micaWin);
  micaWin.webContents.emit("dom-ready");

  assert.deepEqual(noneWin.materialCalls, ["none"]);
  assert.equal(noneWin.backgroundColors.at(-1), "#181B1A", "Paseo's dark window colour before the page paints");
  assert.equal(rendererState(noneWin).tint, "1", "nothing behind the page to tint over");
  assert.equal(micaWin.backgroundColors.at(-1), "#00000000", "an opaque window colour would hide Mica");
  assert.equal(rendererState(micaWin).tint, "0.1");
});

test("Windows: file change re-applies to open windows", async (t) => {
  const { dir, watchers } = settingsDir(t);

  const sandbox = loadPvJs(dir, watchers, "win32");
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);

  await writeUntil(join(dir, "paseo-vibrancy.json"), JSON.stringify({ material: "tabbed" }), () => win.materialCalls.at(-1) === "tabbed");

  assert.equal(win.materialCalls.at(-1), "tabbed", `calls so far: ${JSON.stringify(win.materialCalls)}`);
});

test("Windows: switching live between Mica and none swaps the window colour and the page tint", async (t) => {
  const { dir, watchers } = settingsDir(t);
  const settingsFile = join(dir, "paseo-vibrancy.json");
  writeFileSync(settingsFile, JSON.stringify({ material: "mica", tint: 0.2 }));

  const sandbox = loadPvJs(dir, watchers, "win32");
  const win = makeWindow();
  sandbox.fireBrowserWindowCreated(win);
  win.webContents.emit("dom-ready");

  await writeUntil(settingsFile, JSON.stringify({ material: "none", tint: 0.2 }), () => rendererState(win).tint === "1");
  assert.equal(win.backgroundColors.at(-1), "#181B1A");
  assert.equal(rendererState(win).tint, "1");

  await writeUntil(settingsFile, JSON.stringify({ material: "mica", tint: 0.2 }), () => rendererState(win).tint === "0.2");
  assert.equal(win.backgroundColors.at(-1), "#00000000");
  assert.equal(rendererState(win).tint, "0.2");
});

test("the page knows when Paseo draws the window's buttons: on Windows, outside full screen", (t) => {
  const buttons = (win: FakeWindow) => pageAfter(win).attributes["data-pv-window-buttons"];
  for (const [platform, windowed] of [["win32", "page"], ["darwin", "system"]] as const) {
    const { dir, watchers } = settingsDir(t);
    const win = makeWindow();
    loadPvJs(dir, watchers, platform).fireBrowserWindowCreated(win);
    win.webContents.emit("dom-ready");
    assert.equal(buttons(win), windowed, platform);
    win.setFullScreen(true);
    assert.equal(buttons(win), "system", platform);
    win.setFullScreen(false);
    assert.equal(buttons(win), windowed, platform);
  }
});

test("maximize is left to Electron on both OSes", (t) => {
  for (const platform of ["darwin", "win32"] as const) {
    const { dir, watchers } = settingsDir(t);
    const sandbox = loadPvJs(dir, watchers, platform);
    const win = Object.assign(makeWindow(), { getBounds: () => ({ x: 0, y: 0, width: 800, height: 600 }), setBounds: () => {} });
    sandbox.fireBrowserWindowCreated(win);

    assert.equal("maximize" in win, false, platform);
    assert.equal("isMaximized" in win, false, platform);
  }
});

const GOGO_BOARD = { deviceId: "gogo", name: "GoGo Board 7", vendorId: 0x0461, productId: 0x0020 };
const KEYPAD = { deviceId: "keypad", name: "", vendorId: 0x046d, productId: 0xc31c };

/** Emits `select-hid-device` as Electron does for a page's `requestDevice`; resolves with what `callback` got. */
function requestHidDevice(session: EventEmitter, deviceList: unknown[]): Promise<{ defaultPrevented: boolean; args: unknown[] }> {
  const { promise, resolve } = Promise.withResolvers<{ defaultPrevented: boolean; args: unknown[] }>();
  const event = { defaultPrevented: false, preventDefault: () => (event.defaultPrevented = true) };
  const details = { deviceList, frame: { origin: "https://code.gogoboard.org" } };
  session.emit("select-hid-device", event, details, (...args: unknown[]) => resolve({ defaultPrevented: event.defaultPrevented, args }));
  return promise;
}

test("WebHID in a browser tab: the device the user picks is granted", async (t) => {
  const { dir, watchers } = settingsDir(t);
  const sandbox = loadPvJs(dir, watchers);
  const session = new EventEmitter();
  sandbox.fireWebContentsCreated({ getType: () => "webview", session });
  sandbox.dialogResponse = 1;

  const result = await requestHidDevice(session, [KEYPAD, GOGO_BOARD]);

  assert.equal(result.defaultPrevented, true);
  assert.deepEqual(result.args, ["gogo"]);
  assert.deepEqual(sandbox.dialogs[0].buttons, ["Unknown device (046d:c31c)", "GoGo Board 7 (0461:0020)", "Cancel"]);
  assert.match(sandbox.dialogs[0].message, /^https:\/\/code\.gogoboard\.org /);
});

test("WebHID in a browser tab: Cancel grants nothing", async (t) => {
  const { dir, watchers } = settingsDir(t);
  const sandbox = loadPvJs(dir, watchers);
  const session = new EventEmitter();
  sandbox.fireWebContentsCreated({ getType: () => "webview", session });
  sandbox.dialogResponse = 1;

  const result = await requestHidDevice(session, [GOGO_BOARD]);

  assert.equal(sandbox.dialogs[0].cancelId, 1);
  assert.deepEqual(result.args, []);
});

test("WebHID: tabs sharing a session ask once per request; Paseo's own window gets no chooser", async (t) => {
  const { dir, watchers } = settingsDir(t);
  const sandbox = loadPvJs(dir, watchers);
  const tabs = new EventEmitter();
  const paseoWindow = new EventEmitter();
  sandbox.fireWebContentsCreated({ getType: () => "webview", session: tabs });
  sandbox.fireWebContentsCreated({ getType: () => "webview", session: tabs });
  sandbox.fireWebContentsCreated({ getType: () => "window", session: paseoWindow });

  await requestHidDevice(tabs, [GOGO_BOARD]);

  assert.equal(sandbox.dialogs.length, 1);
  assert.equal(paseoWindow.listenerCount("select-hid-device"), 0);
});

/** Emits `select-hid-device` and reports whether `pv.js` took the request (Electron cancels an unprevented one). */
function chooserTookRequest(session: EventEmitter): boolean {
  const event = { defaultPrevented: false, preventDefault: () => (event.defaultPrevented = true) };
  session.emit("select-hid-device", event, { deviceList: [GOGO_BOARD], frame: null }, () => {});
  return event.defaultPrevented;
}

test("WebHID chooser off: the request is left to Electron, which cancels it; turning it on applies live", async (t) => {
  const { dir, watchers } = settingsDir(t);
  const settingsFile = join(dir, "paseo-vibrancy.json");
  writeFileSync(settingsFile, JSON.stringify({ webHidChooser: false }));
  const sandbox = loadPvJs(dir, watchers);
  const session = new EventEmitter();
  sandbox.fireWebContentsCreated({ getType: () => "webview", session });

  assert.equal(chooserTookRequest(session), false);
  assert.equal(sandbox.dialogs.length, 0);

  let took = false;
  await writeUntil(settingsFile, JSON.stringify({ webHidChooser: true }), () => (took = chooserTookRequest(session)));

  assert.equal(took, true, "timed out after 2s waiting for the settings watcher to turn the chooser on");
  assert.equal(sandbox.dialogs.length, 1);
});
