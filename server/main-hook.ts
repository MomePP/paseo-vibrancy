import { DEVICE_ATTRIBUTE, PLUGIN_IDS, partSpecs } from "../shared/plugin-looks.ts";
import { DEVICE_FILE } from "./device.ts";
import {
  APP_APPEARANCES,
  GLASS_MATERIALS,
  MAC_MATERIALS,
  OPEN_FILES_IN_NEW_TAB_GLOBAL,
  FROST_BLUR_ATTRIBUTE,
  SIDEBAR_EDGES,
  SIDEBAR_EDGE_ATTRIBUTE,
  TOP_BARS,
  TOP_BAR_ATTRIBUTE,
  TOP_BAR_CARD_GAP,
  WINDOW_BUTTONS_ATTRIBUTE,
  WINDOWS_MATERIALS,
} from "../shared/vibrancy.ts";

const PLUGIN_LOOKS_JSON = JSON.stringify(
  PLUGIN_IDS.map((id) => ({
    id,
    parts: partSpecs(id).map((part) => ({ key: part.key, modes: part.modes, default: part.default })),
  })),
);

/**
 * `PV_JS` is the CommonJS source written to the patched copy's resources
 * directory as `pv.js`. It is loaded by the asar hook line
 * (`server/asar.ts`'s `ASAR_HOOK_LINE`) while the first `BrowserWindow`'s
 * options object is still being evaluated — i.e. before any window exists —
 * so it runs entirely in Electron's main process and must be self-contained
 * (no requires of this plugin's modules; the shared names it needs are
 * interpolated into the source below). A throw at load time would break
 * Paseo's launch, so all load-time work is wrapped in a single try/catch and
 * the export, which the hook line passes as the window's `transparent`
 * option, is set regardless of what happens inside it.
 */

export const PV_JS = `"use strict";

var IS_WINDOWS = process.platform === "win32";

var MATERIALS = IS_WINDOWS ? ${JSON.stringify(WINDOWS_MATERIALS)} : ${JSON.stringify(MAC_MATERIALS)};

var GLASS_MATERIALS = ${JSON.stringify(GLASS_MATERIALS)};

var APPEARANCES = ${JSON.stringify(APP_APPEARANCES)};

var TOP_BARS = ${JSON.stringify(TOP_BARS)};

var SIDEBAR_EDGES = ${JSON.stringify(SIDEBAR_EDGES)};

var DEFAULTS = {
  material: IS_WINDOWS ? "acrylic" : "none",
  blurRadius: 30,
  tint: 0.85,
  paneGlass: true,
  openFilesInNewTab: false,
  webHidChooser: true,
  appearance: "system",
  topBar: "fade",
  sidebarEdge: "line",
  frostBlur: true,
};

function clampNumber(value, fallback, min, max) {
  if (typeof value !== "number" || !isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

var PLUGIN_LOOKS = ${PLUGIN_LOOKS_JSON};

function isObject(value) {
  return value !== null && typeof value === "object";
}

// Each plugin and part falls back on its own, as the settings schema does.
function parsePluginLooks(raw) {
  var input = isObject(raw) ? raw : {};
  return PLUGIN_LOOKS.map(function (plugin) {
    var given = isObject(input[plugin.id]) ? input[plugin.id] : {};
    var givenParts = isObject(given.parts) ? given.parts : {};
    return {
      id: plugin.id,
      enabled: typeof given.enabled === "boolean" ? given.enabled : true,
      parts: plugin.parts.map(function (part) {
        var mode = givenParts[part.key];
        return { key: part.key, mode: part.modes.indexOf(mode) !== -1 ? mode : part.default };
      }),
    };
  });
}

function parseVibrancy(raw) {
  var input = raw && typeof raw === "object" ? raw : {};
  return {
    material: MATERIALS.indexOf(input.material) !== -1 ? input.material : DEFAULTS.material,
    blurRadius: clampNumber(input.blurRadius, DEFAULTS.blurRadius, 0, 60),
    tint: clampNumber(input.tint, DEFAULTS.tint, 0, 1),
    paneGlass: typeof input.paneGlass === "boolean" ? input.paneGlass : DEFAULTS.paneGlass,
    openFilesInNewTab: typeof input.openFilesInNewTab === "boolean" ? input.openFilesInNewTab : DEFAULTS.openFilesInNewTab,
    webHidChooser: typeof input.webHidChooser === "boolean" ? input.webHidChooser : DEFAULTS.webHidChooser,
    appearance: APPEARANCES.indexOf(input.appearance) !== -1 ? input.appearance : DEFAULTS.appearance,
    topBar: TOP_BARS.indexOf(input.topBar) !== -1 ? input.topBar : DEFAULTS.topBar,
    sidebarEdge: SIDEBAR_EDGES.indexOf(input.sidebarEdge) !== -1 ? input.sidebarEdge : DEFAULTS.sidebarEdge,
    frostBlur: typeof input.frostBlur === "boolean" ? input.frostBlur : DEFAULTS.frostBlur,
    plugins: parsePluginLooks(input.plugins),
  };
}

try {
  var electron = require("electron");
  var app = electron.app;
  var BrowserWindow = electron.BrowserWindow;
  var fs = require("fs");
  var path = require("path");

  var blur = null;
  if (!IS_WINDOWS) {
    try {
      var blurModule = { exports: {} };
      process.dlopen(blurModule, path.join(__dirname, "blur.node"));
      blur = blurModule.exports;
    } catch (dlopenErr) {
      console.error("[paseo-vibrancy] failed to load blur.node", dlopenErr);
      blur = null;
    }
  }

  function setBlur(handle, radius) {
    if (blur && typeof blur.setBlur === "function") {
      try {
        blur.setBlur(handle, radius);
      } catch (setBlurErr) {
        /* ignore — blur is best-effort */
      }
    }
  }

  function matchCorners(handle) {
    if (blur && typeof blur.matchCorners === "function") {
      try {
        blur.matchCorners(handle);
      } catch (matchCornersErr) {
        /* ignore — best-effort, like blur */
      }
    }
  }

  function setGlass(handle, variant) {
    if (blur && typeof blur.setGlass === "function") {
      try {
        return blur.setGlass(handle, variant);
      } catch (setGlassErr) {
      }
    }
    return false;
  }

  // Paseo's updater offers stock Paseo and hands it to macOS's installer, on
  // "Install" and also on quit. That installer cannot start from a re-signed
  // copy: Paseo would quit, install nothing, and leave it crashing in a loop.
  // null is electron-updater's own answer for "updates are off".
  try {
    var requireFromPaseo = require("module").createRequire(path.join(app.getAppPath(), "package.json"));
    requireFromPaseo("electron-updater").autoUpdater.checkForUpdates = function () {
      return Promise.resolve(null);
    };
  } catch (updaterErr) {
    console.error("[paseo-vibrancy] failed to switch off Paseo's updater", updaterErr);
  }

  var settingsPath = path.join(app.getPath("userData"), "paseo-vibrancy.json");

  // Names this device, so the Vibrancy screen can tell its host from another one (see server/device.ts).
  // Made once, so it survives a change of hostname.
  var deviceFile = path.join(path.dirname(settingsPath), ${JSON.stringify(DEVICE_FILE)});
  var deviceToken = (function () {
    try {
      var saved = fs.readFileSync(deviceFile, "utf8").trim();
      if (saved) {
        return saved;
      }
    } catch (deviceReadErr) {
      /* no file yet */
    }
    var made = require("crypto").randomBytes(8).toString("hex");
    try {
      fs.writeFileSync(deviceFile, made, "utf8");
    } catch (deviceWriteErr) {
      /* the screen then cannot match this page to its host, which it treats as another device */
    }
    return made;
  })();

  function readSettings() {
    try {
      var raw = fs.readFileSync(settingsPath, "utf8");
      return parseVibrancy(JSON.parse(raw));
    } catch (readErr) {
      return parseVibrancy({});
    }
  }

  var current = readSettings();

  // Sets the app's light or dark mode: the materials and glass, native menus
  // and dialogs, and prefers-color-scheme in every page (Paseo's System theme,
  // browser tabs) all follow it. Set before the first window is made, so it
  // never paints in the OS's mode first.
  function applyAppearance() {
    if (electron.nativeTheme) {
      electron.nativeTheme.themeSource = current.appearance;
    }
  }

  applyAppearance();

  // Paseo sets the position of macOS's window buttons itself, level with its
  // top row, so its setter is wrapped to drop them with that row in card mode.
  var placeWindowButtons = new WeakMap();

  function dropWindowButtons(win) {
    if (IS_WINDOWS || !win || typeof win.setWindowButtonPosition !== "function") {
      return;
    }
    var setPosition = win.setWindowButtonPosition.bind(win);
    var stock = win.getWindowButtonPosition();
    var place = function () {
      setPosition(stock && current.topBar === "card" ? { x: stock.x, y: stock.y + ${TOP_BAR_CARD_GAP} } : stock);
    };
    win.setWindowButtonPosition = function (position) {
      stock = position;
      place();
    };
    placeWindowButtons.set(win, place);
    place();
  }

  function apply(win) {
    if (IS_WINDOWS) {
      if (win && typeof win.setBackgroundMaterial === "function") {
        win.setBackgroundMaterial(current.material);
        // Electron resets the window colour to white on "none"; restore stock Paseo's pre-paint colour.
        if (current.material === "none") {
          win.setBackgroundColor(electron.nativeTheme.shouldUseDarkColors ? "#181B1A" : "#ffffff");
        }
      }
      return;
    }
    if (!win || typeof win.setVibrancy !== "function") {
      return;
    }
    var handle = win.getNativeWindowHandle();
    matchCorners(handle);
    var variant = GLASS_MATERIALS.indexOf(current.material);
    var glassShown = setGlass(handle, variant);
    if (variant !== -1) {
      win.setVibrancy(null);
      setBlur(handle, glassShown ? 0 : current.blurRadius);
    } else if (current.material !== "none") {
      win.setVibrancy(current.material);
      setBlur(handle, 0);
    } else {
      win.setVibrancy(null);
      setBlur(handle, current.blurRadius);
    }
  }

  var NEW_TAB_GLOBAL = ${JSON.stringify(OPEN_FILES_IN_NEW_TAB_GLOBAL)};
  var DEVICE_ATTRIBUTE = ${JSON.stringify(DEVICE_ATTRIBUTE)};
  var TOP_BAR_ATTRIBUTE = ${JSON.stringify(TOP_BAR_ATTRIBUTE)};
  var SIDEBAR_EDGE_ATTRIBUTE = ${JSON.stringify(SIDEBAR_EDGE_ATTRIBUTE)};
  var FROST_BLUR_ATTRIBUTE = ${JSON.stringify(FROST_BLUR_ATTRIBUTE)};
  var WINDOW_BUTTONS_ATTRIBUTE = ${JSON.stringify(WINDOW_BUTTONS_ATTRIBUTE)};

  // One attribute per plugin ("on"/"off") and one per part (its mode) on <html>;
  // the stylesheet and the patched plugins' own code read them, so a change shows without a rebuild.
  function pluginAttributes(plugins) {
    var attributes = [];
    plugins.forEach(function (plugin) {
      attributes.push(["data-pv-" + plugin.id, plugin.enabled ? "on" : "off"]);
      plugin.parts.forEach(function (part) {
        attributes.push(["data-pv-" + plugin.id + "-" + part.key, part.mode]);
      });
    });
    return attributes;
  }

  function rendererScript(settings, pageDrawsButtons) {
    return (
      "(function () {" +
      "var style = document.documentElement.style;" +
      "document.documentElement.setAttribute(" + JSON.stringify(DEVICE_ATTRIBUTE) + ", " + JSON.stringify(deviceToken) + ");" +
      "document.documentElement.setAttribute(" + JSON.stringify(TOP_BAR_ATTRIBUTE) + ", " + JSON.stringify(settings.topBar) + ");" +
      "document.documentElement.setAttribute(" + JSON.stringify(SIDEBAR_EDGE_ATTRIBUTE) + ", " + JSON.stringify(settings.sidebarEdge) + ");" +
      "document.documentElement.setAttribute(" + JSON.stringify(FROST_BLUR_ATTRIBUTE) + ", " + JSON.stringify(settings.frostBlur ? "on" : "off") + ");" +
      "document.documentElement.setAttribute(" + JSON.stringify(WINDOW_BUTTONS_ATTRIBUTE) + ", " + JSON.stringify(pageDrawsButtons ? "page" : "system") + ");" +
      pluginAttributes(settings.plugins)
        .map(function (attribute) {
          return "document.documentElement.setAttribute(" + JSON.stringify(attribute[0]) + ", " + JSON.stringify(attribute[1]) + ");";
        })
        .join("") +
      "style.setProperty('--paseo-tint', " + JSON.stringify(String(IS_WINDOWS && settings.material === "none" ? 1 : settings.tint)) + ");" +
      "style.setProperty('--paseo-pane-bg', " +
      JSON.stringify(settings.paneGlass ? "transparent" : "var(--colors-surface1)") +
      ");" +
      "globalThis[" + JSON.stringify(NEW_TAB_GLOBAL) + "] = " + JSON.stringify(settings.openFilesInNewTab) + ";" +
      "})();"
    );
  }

  function applyRenderer(win) {
    var contents = win && win.webContents;
    if (!contents || typeof contents.executeJavaScript !== "function") {
      return;
    }
    try {
      contents.executeJavaScript(rendererScript(current, IS_WINDOWS && !win.isFullScreen())).catch(function () {});
    } catch (executeErr) {}
  }

  app.on("browser-window-created", function (_event, win) {
    apply(win);
    dropWindowButtons(win);
    // Paseo creates its main window with show: false and shows it on
    // ready-to-show; an NSWindow that has never been ordered on screen
    // has no window-server number yet, so the blur call issued above
    // targets nothing. Re-apply once the window actually appears.
    if (win && typeof win.on === "function") {
      win.on("show", function () {
        apply(win);
      });
      ["enter-full-screen", "leave-full-screen"].forEach(function (change) {
        win.on(change, function () {
          applyRenderer(win);
        });
      });
    }
    if (win && win.webContents && typeof win.webContents.on === "function") {
      win.webContents.on("dom-ready", function () {
        applyRenderer(win);
      });
    }
  });

  // Electron leaves the WebHID chooser to the app: without a
  // select-hid-device handler, navigator.hid.requestDevice() resolves to []
  // and no picker appears. Paseo's browser tabs are <webview> guests, so
  // each guest session gets a native chooser listing the devices the page's
  // filters matched. Only the device the user picks is granted. With
  // webHidChooser off the event is left unhandled, which Electron cancels:
  // stock behaviour. The setting is read per request, so the toggle is live.
  var hidSessions = new WeakSet();

  function frameOrigin(frame) {
    try {
      return frame && frame.origin ? frame.origin : "This page";
    } catch (originErr) {
      return "This page";
    }
  }

  function chooseHidDevice(event, details, callback) {
    if (!current.webHidChooser) {
      return;
    }
    event.preventDefault();
    var devices = details.deviceList || [];
    var options = {
      type: "question",
      message: frameOrigin(details.frame) + " wants to connect to a HID device",
      detail: devices.length ? "Choose a device." : "No compatible device is connected.",
      buttons: devices
        .map(function (device) {
          var ids = device.vendorId.toString(16).padStart(4, "0") + ":" + device.productId.toString(16).padStart(4, "0");
          return (device.name || "Unknown device") + " (" + ids + ")";
        })
        .concat(["Cancel"]),
      defaultId: 0,
      cancelId: devices.length,
      noLink: true,
    };
    var parent = BrowserWindow.getFocusedWindow();
    var shown = parent ? electron.dialog.showMessageBox(parent, options) : electron.dialog.showMessageBox(options);
    shown.then(
      function (result) {
        var device = devices[result.response];
        if (device) {
          callback(device.deviceId);
        } else {
          callback();
        }
      },
      function () {
        callback();
      },
    );
  }

  app.on("web-contents-created", function (_event, contents) {
    if (contents.getType() !== "webview" || hidSessions.has(contents.session)) {
      return;
    }
    hidSessions.add(contents.session);
    contents.session.on("select-hid-device", chooseHidDevice);
  });

  var watchTimer = null;
  try {
    var watcher = fs.watch(path.dirname(settingsPath), function (_eventType, filename) {
      if (filename !== path.basename(settingsPath)) {
        return;
      }
      clearTimeout(watchTimer);
      watchTimer = setTimeout(function () {
        current = readSettings();
        applyAppearance();
        BrowserWindow.getAllWindows().forEach(function (win) {
          apply(win);
          applyRenderer(win);
          var place = placeWindowButtons.get(win);
          if (place) {
            place();
          }
        });
      }, 50);
    });
    if (watcher && typeof watcher.unref === "function") {
      watcher.unref();
    }
  } catch (watchErr) {
    /* ignore — directory may not exist yet */
  }
} catch (loadErr) {
  console.error("[paseo-vibrancy] load-time failure, Paseo will still launch", loadErr);
}

// Windows' backdrop materials need no transparency, and Electron drops
// WS_THICKFRAME from a transparent window: no snap, edge resize, native
// maximize or rounded corners.
module.exports = !IS_WINDOWS;
`;
