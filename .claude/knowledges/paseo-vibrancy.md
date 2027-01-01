# paseo-vibrancy: how it works

Paseo runs from a patched copy at `~/Applications/Paseo-Vibrancy.app`. The
patches — transparency/vibrancy, oxocarbon ANSI colours (optional), terminal
metrics from the Terminal settings (optionally overridden by the Ghostty
config) — are applied by this Paseo
plugin (manifest id `paseo-vibrancy`), installed with
`paseo plugin install github:MomePP/paseo-vibrancy` (or a local clone path)
and rebuilt from Settings > Plugins > paseo-vibrancy > `…` > Vibrancy inside
the app — no cron, no shell hook, no manual invocation. The plugin replaced
an earlier standalone script that did the same patching by hand before
Paseo supported plugins.

The companion oxocarbon theme lives in a separate repo/plugin,
`MomePP/paseo-oxocarbon` (id `paseo-oxocarbon`); the oxocarbon ANSI palette
is applied to the terminal by default, independent of the active Paseo theme,
and can be switched to Paseo's stock palette in the Terminal settings.

## Why a patched copy at all, and why it has to be a copy

Established by experiment against Paseo 0.11.0-beta.3:

| Constraint | Detail |
| --- | --- |
| A patched bundle must be re-signed locally | A copy of the notarized app with modified resources but the *original* signature kept is held at launch by Gatekeeper (`GK evaluateScanResult: 3 … Prompt shown`; `spctl`: "a sealed resource is missing or invalid"). The unmodified build assesses `accepted, Notarized Developer ID`. |
| `/Applications/Paseo.app` can't be patched in place | Write-protected against a non-Paseo responsible process (App Management, `EPERM`), and keeping Paseo's in-app updater pointed at a patched bundle would just let it overwrite the patches anyway. |
| Hardened runtime, no `disable-library-validation` | An unsigned `blur.node` only loads because the whole copy is ad-hoc signed (`codesign --force --deep --sign -`). |
| Server plugins have full Node | `index.server.ts` is esbuild-compiled and runs in a forked daemon subprocess with no permission flags; `node:` imports are only forbidden from client code. |
| Plugin registration | `~/.paseo/config.json` → `plugins.<id>` (`{"source":"directory","path":…,"enabled":true}`), outside the app bundle — a plugin directory, not an installed app resource. |
| `desktop-settings.json` has no `daemon` block | `keepRunningAfterQuit` defaults `false`: quitting the app stops the daemon and every plugin subprocess, including this one mid-build. |
| Isolated dev/test instance | `PASEO_HOME` (daemon home — point its `config.json` at a free port) and `PASEO_ELECTRON_USER_DATA_DIR` (userData + single-instance lock) run a second, independent Paseo without touching the live one. `--user-data-dir` is ignored by Electron here. |

Paseo's designated requirement, used by `verifyPaseoSignature` to confirm a
downloaded release is really Paseo before anything is built from it:

```
identifier "sh.paseo.desktop" and anchor apple generic and certificate 1[field.1.2.840.113635.100.6.2.6] and certificate leaf[field.1.2.840.113635.100.6.1.13] and certificate leaf[subject.OU] = "99ZMJMKU9Y"
```

## Layout

```text
paseo-plugin.json          { "id": "paseo-vibrancy", "requirements": { "paseo": ">=0.20.0" } }
package.json, tsconfig.json
index.client.tsx            settings screens, Command Center items, update notice (renderer)
index.server.ts             registers the five RPC handlers (daemon subprocess)
client/                     VibrancyScreen (one tab), use-vibrancy.ts (shared state hook),
                             host-state.ts (state carried between tabs), tabs.ts, plugin-tabs.ts,
                             a section component per tab, build-state.ts, number-input.ts,
                             Button, BuildConfirm, NumberRow, RangeRow, update-notice.ts
server/                     asar.ts, build.ts, ghostty.ts, main-hook.ts, blur.ts,
                             patch-engine.ts, patch-renderer.ts, renderer-patches.ts,
                             release.ts, status.ts, swap.ts, settings-file.ts
shared/                     rpc.ts (zod contracts), vibrancy.ts (settings schema/defaults),
                             build-progress.ts (build steps, weights, overall fraction)
test/                       node --test
```

| Part | Runtime | Role |
| --- | --- | --- |
| `index.client.tsx`, `client/` | renderer | Vibrancy settings tabs, Command Center items, update notice |
| `index.server.ts`, `server/` | daemon subprocess (full Node) | release fetch/verify, build, swap, settings file |
| `pv.js` (generated into the bundle) | Paseo's Electron main process | per-window material/Liquid Glass/blur, live `--paseo-*` CSS variables and new-tab flag in each window's page, watches the settings file, WebHID chooser for browser tabs |
| `blur.node` (compiled into the bundle) | Paseo's Electron main process | `setBlur(handle, radius)` via private CGS calls, `dlsym`'d so a missing symbol is a no-op, not a crash; `matchCorners(handle)` keeps the window server's corner radius equal to AppKit's; `setGlass(handle, variant)` adds, swaps or (variant < 0) removes the window's Liquid Glass `NSGlassEffectView` (macOS 26+; `false` without the class) |

## WebHID chooser for browser tabs (`pv.js`)

Paseo's browser tabs are `<webview>` guests on the `persist:paseo-browser`
partition (`dist/features/browser-profile.js`). Electron gives an app no HID
chooser: with no `select-hid-device` listener on the session,
`navigator.hid.requestDevice()` resolves to `[]` and nothing is shown.
Paseo 0.13.0 sets no listener and no permission handlers, so stock Paseo
cannot use WebHID at all (observed: code.gogoboard.org's Connect returned
`[]` with a GoGo Board 7, `0461:0020`, plugged in).

`pv.js` listens on `app`'s `web-contents-created`; for a `webview` guest it
adds one `select-hid-device` listener per session (a `WeakSet` dedupes the
guests that share the partition). With `webHidChooser` off (read from
`current`, the watched settings file, per request, so the toggle is live)
the listener returns without `preventDefault()`; Electron then cancels the
request, exactly as with no listener. With it on, the listener calls
`preventDefault()` and
shows `dialog.showMessageBox` (a sheet on the focused window) with one button
per device, `<name> (<vid>:<pid>)` in 4-digit hex, plus Cancel. The picked
device's `deviceId` goes to `callback`; Cancel, a dialog error, or an empty
list calls `callback()` with no argument, which Electron treats as cancel.
The dialog lists only what Chromium already filtered: the page's filters,
minus devices whose reports are all protected (Chromium logs "Chooser dialog
is not displaying a device whose reports are all protected" for the GoGo
board's keyboard interface; its raw-HID interface is listed).

Permission checks need no handler: with none set, Electron allows them, and
Paseo sets none. No `setDevicePermissionHandler` either, so a grant lasts for
the session (Chromium's default), not across relaunches. Paseo's own window
(`getType() === "window"`) gets no listener.

Verified on a patched 0.13.0 copy run isolated (`PASEO_HOME` +
`PASEO_ELECTRON_USER_DATA_DIR`, `--remote-debugging-port`): a webview on
`persist:paseo-browser` calling `requestDevice({filters:[{vendorId:0x0461}]})`
with a CDP `userGesture` resolved to `GoGo Board 7 461:20` with one collection.

## Live appearance settings

Schema lives in `shared/vibrancy.ts`, persisted by the server to
`~/Library/Application Support/Paseo/paseo-vibrancy.json`:

```ts
{ material: "none" | "sidebar" | "hud" | "under-window" | "fullscreen-ui"
            | "menu" | "popover" | "titlebar" | "header" | "sheet"
            | "window" | "content" | "under-page" | "selection" | "tooltip"
            | "glass-regular" | … | "glass-cartouche-popover",  // 24 LIQUID_GLASS ids
  blurRadius: number,   // 0–60, used when material is "none" (or glass is unavailable)
  tint: number,         // 0–1
  paneGlass: boolean,
  openFilesInNewTab: boolean,
  webHidChooser: boolean,
  appearance: "system" | "light" | "dark" }  // plus `terminal`, see below
```

Defaults: `{ material: "none", blurRadius: 30, tint: 0.85, paneGlass: true,
openFilesInNewTab: false, webHidChooser: true, appearance: "system" }`. `pv.js` parses
`openFilesInNewTab`, `webHidChooser` and `appearance` alongside the appearance fields (same
defaults), so they follow the file without a restart. `appearance` is
`nativeTheme.themeSource`, set at load (before the first window) and on each
file change; Paseo's own main process never sets it, so stock Paseo always
follows the OS. Verified in an isolated 0.22.0 copy with macOS in Dark: Light
turns `prefers-color-scheme` light and the UI light, Dark turns it back, live.

Every live value is applied by `pv.js` on the device that owns the file, never
by the plugin client (see the per-host client gotcha below). The Vibrancy
screen saves to the host picked in its header; that host's daemon writes its
own file, and that device's `pv.js` picks the change up.

- **Main process (`pv.js`).** Loaded by the asar window-options hook line
  `transparent:require(process.resourcesPath+"/pv.js"),visualEffectState:"active",`
  — 79 bytes, space-padded into the 80-byte original
  `backgroundColor: (0, window_manager_js_1.getWindowBackgroundColor)(systemTheme),`
  slot so every byte offset inside the asar stays put. `pv.js` ends with
  `module.exports = !IS_WINDOWS`, so the `require` yields `transparent: true`
  on macOS and `false` on Windows (see the Windows "Window" row).
  `visualEffectState` rides in the same slot because Electron has no runtime
  setter for it — it only keeps a material from going flat when the window
  loses focus, read once by `setVibrancy`. A `glass-*` material:
  `blur.setGlass(handle, variant)`, where `variant` is the id's index in
  `LIQUID_GLASS` (`shared/vibrancy.ts`, AppKit's `_variant` order, copied
  from DiaTweaks' `DPGlasses`), plus `win.setVibrancy(null)` and
  `blur.setBlur(handle, 0)`; when `setGlass` returns `false` (no
  `NSGlassEffectView` before macOS 26) the blur radius stands in. Any other
  material ≠ `"none"`: `win.setVibrancy(material)` and
  `blur.setBlur(handle, 0)`. Material `"none"`: `win.setVibrancy(null)` and
  `blur.setBlur(handle, blurRadius)`. Every `apply` calls
  `blur.setGlass(handle, -1)` for a non-glass material, so switching away
  removes the glass view, and `blur.matchCorners(handle)` first (see the
  corners gotcha below). The material lists are interpolated from
  `shared/vibrancy.ts` with `JSON.stringify`; the defaults are hand-mirrored.
  The glass view sits at the bottom of `window.contentView`, where Electron
  puts its `NSVisualEffectView`, one per window (an associated object). A
  glass view whose `_variant` differs is removed and recreated (DiaTweaks
  does the same, saying a drawn glass view ignores a new variant).
  `setGlass` treats the class as missing unless it responds to `_variant`
  and `set_variant:`, so a macOS that drops the private key gets the blur
  fallback instead of an uncaught `NSUnknownKeyException`.
- **Renderer (also `pv.js`).** On every window's `webContents` `dom-ready`
  (each load and reload) and on every settings-file change, `pv.js` runs a
  small `executeJavaScript` script in the page that sets on
  `document.documentElement`:
  - `--paseo-tint` — consumed by the body wash rule:
    `--paseo-wash-base: var(--colors-surface1, <stock hex>); background-color: color-mix(in srgb, var(--paseo-wash-base) calc(var(--paseo-tint, <default>) * 100%), transparent);`
    (`--paseo-wash-base` is also the solid floating backdrop's flood colour).
    It applies in both modes: the fallback is white, and `<stock hex>` under
    `prefers-color-scheme: dark`. Stock's flash guard is dark-only, and until
    0.11.0 the wash stayed inside it, so light mode was bare glass. A forced
    Light over a dark desktop showed through as mid-grey: (133,133,133), now
    (203,203,203) at tint 0.6 and (233,233,233) at 0.85, measured with
    `screencapture -l` (CDP screenshots don't include the native glass).
  - `--paseo-pane-bg` — `transparent` when `paneGlass`, else
    `var(--colors-surface1)`; consumed by the navigator backdrop patch.

  It also sets `globalThis.__paseoOpenFilesInNewTab`
  (`OPEN_FILES_IN_NEW_TAB_GLOBAL`, interpolated into `PV_JS`) to
  `openFilesInNewTab`. The renderer's `canReplacePreview` (file branch) is
  patched unconditionally to read that global at call time, so the toggle is
  live; with the plugin disabled `pv.js` still sets it from the file, so the
  last saved value stays in force. The first build after updating the plugin
  is needed to carry the patch.
- **Vibrancy settings** (one `addSettingsScreen` per tab, ids `appearance`,
  `terminal`, `general`, `build`, then `better-paseo` and `genui`; Paseo draws a
  native tab per screen in registration order, and the page is
  `paseo://app/settings/hosts/<server id>/plugins/paseo-vibrancy/appearance`).
  Every tab is `VibrancyScreen` with a `tab` prop, a separate mount, so
  `client/host-state.ts` keeps per host the last settings, status, the save
  chain and the page width: a new mount starts from them, and reads settings
  only after the save in flight has landed (an edit made while it reads wins).
  Appearance: Material (`SettingsSelect`), Blur radius and Tint (`RangeRow`, a
  transparent `<input type="range">` over divs that draw the track and thumb),
  Main pane glass (`SettingsSwitch`); every change goes through the
  `use-vibrancy.ts` hook, which saves (debounced 150 ms, flushed on unmount) to
  the host picked in the header; that device's `pv.js` applies it from the
  file. General: Open files in a new tab and the WebHID device chooser
  (`SettingsSwitch`). Terminal: an "Apply terminal changes" row first (rebuild
  and restart, enabled when `runningVibrancyBuild && !fingerprintMatches`),
  then the settings below. Font size and left padding are `NumberRow` boxes
  (`client/number-input.ts` parses: decimal comma allowed, snaps to the step,
  rejects empty, non-numeric and out-of-range text); line height stays a
  slider on web and a select on native. Rows Ghostty overrides are disabled and
  hinted "Set by Ghostty config". Build: Paseo version, Updates (Check plus
  one build button from `buildAction`), progress, and the last build report
  folded behind a summary. Every build that restarts Paseo asks first
  (`BuildConfirm`, a `Modal`). In stock (unpatched) Paseo every tab but Build
  starts with a "Not running the Vibrancy build" row that opens Build.
- **Plugin tabs.** `client/plugin-tabs.ts` registers the `better-paseo` and
  `genui` screens only for plugins present in `paseo.config.get().config.plugins`
  with `enabled !== false` (both when the read fails or has no `plugins`). It
  checks at load and whenever a screen mounts, adds or removes only what
  changed, re-registers a later tab to keep better-paseo before genui, and
  never re-registers the screen that is open.
- **Command Center.** "Vibrancy settings" opens `appearance`; "Update or
  rebuild Vibrancy" opens `build`.

## Terminal settings (baked in at build time)

`settings.terminal`, all fields with `.catch` defaults (a missing or
malformed object parses to the defaults):

| Field | Range / values | Default |
| --- | --- | --- |
| `followGhostty` | boolean | `true` |
| `fontSize` | 8–32 step 0.5, or `null` = Paseo's Code size | 13.5 |
| `lineHeight` | 1.0–2.0 step 0.05 | 1.1 |
| `fontWeight` / `fontWeightBold` | 100–900 step 100 | 400 / 600 |
| `cursorStyle` | `bar`, `block`, `underline` | `bar` |
| `paddingLeft` | 0–40 integer px | 10 |
| `ansi` | `oxocarbon`, `paseo` | `oxocarbon` |

Unlike appearance, none of this is live: `pv.js` ignores `terminal`, and the
values land in the renderer bundle on the next Rebuild. `resolveTerm`
(`server/ghostty.ts`) turns them into `TermMetrics`; padding becomes
`0 0 0 <paddingLeft>px`. With `followGhostty` on, Ghostty's `font-family`,
`font-style`, `font-style-bold`, `cursor-style` and percentage
`adjust-cell-height` override the matching fields and are returned as
`fromGhostty`, an object of the values it set (keys: `fontFamily`, `fontWeight`,
`fontWeightBold`, `cursorStyle`, `lineHeight`); with it off the file is not
read and `fontFamily` is `null` (Paseo's Code font). A `null` `fontSize`
keeps Paseo's own settings-sync behaviour for size.

## RPC contracts (`shared/rpc.ts`)

| RPC | Input | Output |
| --- | --- | --- |
| `vibrancy.status` | — | host `platform` (`darwin`/`win32`), running version, built-from version, fingerprint match, `ghostty` (the terminal values the Ghostty config sets, `{}` unless the saved settings follow it), latest known release, last build report, last build error, `building`, `progress` (`{ step, fraction, detail }` or `null`; see "Build is asynchronous") |
| `vibrancy.check-update` | - | latest release `{version, zipUrl, size, algorithm, digest}` (`digest` hex; `sha512` on macOS, `sha256` on Windows) or `null`, plus an error string |
| `vibrancy.build` | `{ version?: string, restart: boolean }` | `{ ok, report: [], error }` — returns immediately once queued (see "Build is asynchronous" below), never waits for the build itself |
| `vibrancy.get-settings` / `vibrancy.set-settings` | settings (appearance + `terminal`) | settings; the RPC schema accepts either OS's materials and `set-settings` narrows to the host's own before saving |

**Gotcha: RPC names must be lowercase.** `defineRpc` throws on a camelCase
`name` — the SDK enforces a lowercase-with-dots pattern, pinned by a
dedicated test (`test/rpc-names.test.ts`) asserting every exported RPC's
`name` matches the pattern the SDK accepts.

**Gotcha: Paseo's theme tokens are not the plugin's names.** The oxocarbon
theme plugin maps its eight colours onto Paseo's internal semantic set by
*position*, not name — read off the bundle's own `buildDarkSemanticColors`:
`surface0→background`, `surface1→raised` (this is the one that controls how
bright the whole content pane reads, not `background`), `surface2→control`,
`surface3→border`, `surface4→ring`, `surfaceSidebar→background`,
`foregroundMuted→mutedForeground`, `foregroundExtraMuted→ring`. Getting this
wrong silently produces a theme that applies but reads wrong. From 0.16.0 a
plugin theme's `surface3`/`surface4` are derived from `background` and
`foreground` unless the theme names them, and `surfaceSidebarSelected` is
derived from the sidebar colour (upstream #9579): oxocarbon's `surface3` is
#414243 there, not `border`.

## Release fetch and verification (`server/release.ts`)

1. `GET https://api.github.com/repos/getpaseo/paseo/releases?per_page=20`;
   pick the newest non-draft release by semver — nightlies (`-nightly.` tags,
   published since 2026-12-18) do not count; Paseo has published no beta since
   0.19.0-beta.1 and dropped the beta updater channel in 0.22.0,
   `rolloutHours` is ignored.
2. Fetch that tag's `latest-mac.yml` or `nightly-mac.yml`
   (first present; `fetchRelease` still resolves a running nightly); hand-roll
   the electron-builder yml just far enough to pull the `Paseo-<ver>-arm64.zip`
   entry's `sha512`/`size` out of its `files:` list (no YAML dependency — the
   format is small and fixed). The base64 sha512 becomes a hex `digest`.
3. Download to `~/Library/Caches/paseo-vibrancy/`, hashing while streaming
   (zips run ~186 MB; nothing is buffered in memory). Size and digest
   must both match what the yml published, or the download is rejected and
   the cache dir is left exactly as found.
4. `ditto -x -k` the zip, then
   `codesign --verify --deep --strict -R='<designated requirement above>'`
   on the extracted bundle. This is the identity check (really Paseo, not a
   same-named impostor); the sha512 above is the integrity check (the bytes
   electron-builder actually published). Both must pass.
5. Move the verified app into `~/Library/Caches/paseo-vibrancy/Paseo-<ver>.app`
   as the build source; `sweepOlderPristine` deletes strictly-older cached
   copies for the same keep-version (parse failures are left alone rather
   than guessed at).

Without network, `build` falls back to the cached pristine app for the
version being built (`cachedPristine`).

## Build (`server/build.ts`, into `~/Applications/.Paseo-Vibrancy.staging.app`)

1. `ditto` the pristine source into staging.
2. `asar.ts`: a single same-length replace in `app.asar` (the window-options
   hook line above). A length change aborts rather than risk corrupting the
   archive's internal offsets.
3. Renderer bundle, its chunks + `index.html` (`patch-renderer.ts`,
   `renderer-patches.ts`): every renderer patch, with its own anchors,
   occurrence counts, and `ok`/`MISSED`/sweep semantics — alpha helper,
   surface alphas (the terminal background clears as `#rrggbb00`, not rgba():
   Paseo's daemon rejects a non-hex terminal default colour, and a second
   patch hands it the opaque hex back), overlay panel fill (below 600px, or for
   the desktop sidebar's overlay, `MobilePanelOverlay` slides the sidebars over
   the page instead of docking them; stock fills them from `surface0`,
   cleared here, so the chat showed through; they get `var(--paseo-wash-base)`
   after their own `panelStyle`), page hover and selection, window chrome
   payload, terminal metrics + sync,
   diff scroll clear, overlay surfaces (annotate card, toast pill), readable
   surface0 foregrounds, hover fills, backdrop masks,
   trailing scrim, kebab chip, row shortcut id, file tab reuse guard
   (`"file"===…nextTarget.kind&&!globalThis.__paseoOpenFilesInNewTab&&…`),
   navigator backdrop
   (now `var(--paseo-pane-bg, transparent)`), oxocarbon ANSI, floating-surfaces
   stylesheet (`<style id="paseo-vibrancy-floating-surfaces">`, glass since 0.3.0) + xterm
   padding + workspace title weight (`font-weight: 500 !important` on
   `[data-testid="workspace-header-title"]`; stock is 300 from 720px up via
   a unistyles media rule; font smoothing deliberately left at stock
   `antialiased` — `auto` read as bold), flash-guard → tint rule. The
   terminal metrics come from
   `resolveTerm(settings.terminal)` in `server/ghostty.ts`; `buildStaging`
   reads the saved settings with `readSettings(opts.settingsFile)`. The
   oxocarbon ANSI patch runs only when `terminal.ansi === "oxocarbon"`; with
   `"paseo"` the stock palette stays and no note is emitted for it.
4. Write `pv.js` (`server/main-hook.ts`); compile `blur.node`
   (`server/blur.ts`) with `clang -bundle -undefined dynamic_lookup -framework AppKit -fobjc-arc`.
   A failed compile reports `MISSED window blur: <reason>` but the vibrancy
   materials keep working — blur and Liquid Glass are best-effort, not
   load-bearing.
5. The stock updater is switched off at launch, by `pv.js` replacing
   `checkForUpdates` on electron-updater's `autoUpdater` with one that
   resolves `null`; every check, download and install in Paseo's
   `app-update-service.js` starts from it. The build only asserts that the
   asar still makes that call (`stock updater off`). Pointing
   `app-update.yml` at a dead address stopped working: Paseo calls
   `setFeedURL` for GitHub in code (seen in 0.22.3), so the file is never
   read. A 0.22.3 copy downloaded stock 0.22.4 that way. In Paseo's default
   "Auto" mode quitting then runs Squirrel's installer. Tested on a throwaway
   copy: it accepts the update, but `ShipIt` dies in dyld (library validation
   rejects `Mantle` in an ad-hoc signed bundle), so nothing is installed and
   launchd restarts it every ~10 s until logout (`launchctl bootout
   gui/$UID/sh.paseo.desktop.ShipIt`). The swap script deletes the staged
   download before it quits an older copy, which normally stops that. It is
   not enough alone: the old copy checks again while it quits and downloads
   the file a second time (seen 2026-12-24, 0.22.3 to 0.22.4, ~400 MB left
   behind), and an earlier plain quit may have started the loop already. So
   once the old copy is gone the script also boots that launchd job out and
   deletes both Caches folders. A swap from stock Paseo skips this: there the
   installer works and may be replacing `Paseo.app` at that moment.
6. `PlistBuddy -c 'Set :ElectronAsarIntegrity:Resources/app.asar:hash …'`
   (not `plutil -replace` — the key name contains a dot, which `plutil`
   would read as two nested keys).
7. Write the build stamp (`.vibrancy-build`, format `<version>|vibrancy=<fingerprint>`,
   `\nmissed` appended if any patch was `MISSED`) **before** signing — once
   the bundle is sealed, anything added under `Contents/Resources`  makes
   `codesign --verify` report a missing sealed resource.
8. `signAdHoc`: `codesign --force --deep --sign -` (ad-hoc), then the outer
   bundle alone again with
   `-r='designated => identifier "<CFBundleIdentifier>"'`. Editing anything
   under `Contents/` invalidates the Developer ID signature, and the
   hardened runtime refuses to launch unsigned. The second pass is for TCC;
   see "Privacy grants follow the designated requirement" below.

`buildFingerprint` hashes every byte-affecting input — `BUILD_TABLES` (every
renderer/html patch table and constant), the asar hook anchor/line, `pv.js`,
the blur source and its clang flags, `DEAD_UPDATE_YML`, and the resolved
terminal metrics (`TermMetrics`, which includes `ansi` and the Ghostty
overrides actually applied) — so any edit to a patch, the main-process hook,
blur, the saved terminal settings, or the Ghostty
config changes the stamp. `vibrancy.status`'s `fingerprintMatches` compares
the *running* bundle's stamped fingerprint against a fresh
`buildFingerprint(resolveTerm(readSettings().terminal).term)`, so "Rebuild
needed" reflects source drift and saved-setting changes since the last build,
not just a version bump.

## Build is asynchronous (`index.server.ts`)

Paseo's daemon rejects a plugin RPC that runs past its 30 s timeout. A
rebuild from the cached pristine app takes ~4.5 s; an Update (~186 MB download + `ditto` + `codesign --deep`
verify + build) routinely blows past 30 s. So `vibrancy.build` never awaits
the build: it returns `{ok:true}` the instant the job is queued (or
`{ok:false, error:"build already running"}` if one is already in flight)
and the job itself runs in the background through `BuildQueue`. The job
records its own outcome — `lastReport` and a
`lastError: string | null` in `vibrancy.status` — before it settles, success
or failure, including the partial `report` `buildStaging` attaches to a
thrown error (notes collected before the failing step). `restart: true`
only calls `startSwap` once the build has actually succeeded.

While the job runs, `progress` in `vibrancy.status` is
`{ step, fraction, detail }`. `BUILD_STEPS` (`shared/build-progress.ts`)
lists the steps in run order with weights in measured seconds (download is
network-bound and weighted 20): `download`, `extract`, `verify`, `copy`,
`patch`, `compile`, `sign`. A rebuild from a cached pristine copy plans
`copy`..`sign`; a build that has to download plans `download`..`sign`
(`buildPlan`). `fraction` is overall 0..1, computed only by
`overallFraction`: finished planned weights plus the current step's own
fraction times its weight, over the planned total. Only the download
reports progress inside a step (its byte fraction, `detail` like
`"84 / 186 MB"`); every other step reports its start through
`downloadVerified`'s `onProgress` or `buildStaging`'s `onStep`. `patch`
covers asar, renderer, html and `pv.js`; the updater check and plist edit
(milliseconds) run after `compile` starts. Measured on beta.4: copy
~0.3 s, patch ~1.9 s, compile ~0.7 s, sign ~1.6 s. `patchRenderer` is
synchronous, so `vibrancy.status` cannot answer for those ~1.7 s. On
failure, or success without restart, `progress` returns to `null`; after a
successful `restart: true` job it stays `{ step: "restart", fraction: 1 }`,
since the swap quits this process within about a second.

`client/use-vibrancy.ts` polls `vibrancy.status` every 500 ms while a
build runs. The polling is an effect keyed on `buildQueued ||
status.building`, not a loop owned by the button handler, so reopening a
tab mid-build picks the live bar back up from the first status fetch.
`buildQueued` is set once `vibrancy.build` queues, so polling starts even
before a status showing `building` has arrived (and catches a job that
fails instantly). Build buttons and appearance controls stay disabled
while polling. When `building` turns false it toasts `lastError`, or the
button's success message; a screen that joined a build already running
has none and shows "Build finished". With `progress` non-null the Build
card shows a row above the actions: the step's label ("Restarting Paseo"
for `restart`), `detail` as hint, and a 4 px accent bar with the
percentage.

## Swap and restart (`server/swap.ts`)

`build({ restart: true })` spawns a detached POSIX sh script
(`detached: true`, `stdio: "ignore"`, `unref()`) that survives the moment
Paseo — and this plugin's own server subprocess, a child of Paseo's daemon —
quits. The script itself traps SIGHUP so the process group's
controlling-terminal hangup on quit can't cut it short either. Every step
(and the failure reason) is appended, timestamped, to
`~/Library/Logs/paseo-vibrancy-swap.log` (`exec >>LOG 2>&1` at the top of the
script) — nothing else observes a detached, unref'd child's output, so
without the log a silent failure here just looks like Paseo never reopened.

With `quit: true` it asks the running patched copy to quit by bundle id
(`osascript … quit`), then polls `pgrep -a -f` on the bare executable
path(s) — anchored (`^…$`) and regex-escaped, so a path containing `(`, `)`,
`+` or `.` still matches only itself — up to 60 s (120 × 0.5 s) before
giving up. Bootstrapping from stock `/Applications/Paseo.app`, the
*currently-running* exe differs from the *target* (`Paseo-Vibrancy.app`)
exe the swap is about to replace, so the handler also passes `runningExe`
(the running bundle's `Contents/MacOS/<CFBundleExecutable>`, read via
`execName`, falling back to `"Paseo"`); the wait only ends once neither
process matches.

Each `mv` is checked and the failure paths matter: a failed trash-move
leaves `staging` untouched; a failed staging→target move (dangling
`staging`, read-only `target` parent, …) restores the trashed copy from
`$TRASHED` rather than leaving the user with no app at all or a
half-swapped bundle. `target` is never left holding both the old and new
bundle nested inside each other. On *any* failure after the quit request —
the wait timing out, a failed trash-move, or a failed staging-move (already
rolled back) — the script reopens `previousApp`, the app that was running
(stock `/Applications/Paseo.app` when bootstrapping, otherwise `target`,
back to the old bundle by that point), when `open` is true, then exits 1.

`restart: false` (the only mode this plugin's own install/smoke steps use)
never calls `startSwap`; `buildStaging` already deletes any prior `staging`
before writing a new one, so there is nothing left over to swap in later —
a subsequent "Rebuild & restart" always starts from a fresh build, not a
leftover staging copy.

## Update notice

On client load, `index.client.tsx` calls both `checkUpdate` and `status` (not
status alone — status's `latest` is empty at launch, so a status-only poll
would never surface the toast on a fresh session). A newer release shows a
conditional sidebar header row (`addSidebarHeaderItem` with a `SidebarRow`,
id `vibrancy-update`) that opens the Build tab with `openSettings("build")`; a
fingerprint mismatch (plugin edited since the last build) shows "Vibrancy
rebuild needed" the same way. The row component comes from `index.client.tsx`,
so `client/update-notice.ts` still loads under plain Node for its tests. The
SDK's toast is hook-only (`useToast`, usable only inside a rendered screen), so
the launch-time notice is a sidebar row registered and removed imperatively
from `contribute()`; `useToast` is used only for in-screen action results (a
build finishing, an update completing).

On the host's own Vibrancy page the notice is Paseo's card instead.
`NATIVE_UPDATES` hands Paseo's shared updater (sidebar card and Settings >
About) a port on the page global `__paseoVibrancyUpdates`, and
`client/native-update.ts` connects to it once `vibrancy.status` shows the page
is this host's (`pageRelation`). A new release shows
Paseo's progress bar during the download; a rebuild reads "v<Paseo>
(Vibrancy <fingerprint>) is ready to install". Paseo remembers a dismissed
card by that version text, so any later change shows again. Paseo's first
check runs before plugins load, so the bridge holds it until the port
connects. Client code cannot import `package.json`: Paseo compiles only
modules under `client/`, `server/` and `shared/`, which the tests don't show.

## Gotchas found during implementation

- **The server runs on Electron's Node, where `fs` treats `*.asar` as a
  directory** — the plugin server is a child of Paseo's daemon (`Paseo
  Helper`, ELECTRON_RUN_AS_NODE). Async `rm -r` of a bundle fails with
  ENOTEMPTY on `Contents/Resources` (it recurses into `app.asar` instead of
  unlinking it) and `readFile(app.asar)` is ENOENT. Bundle file I/O goes
  through `server/fs.ts`, which picks Electron's `original-fs` and falls back
  to `node:fs` under plain Node. Plain-Node tests and scripts can't see this:
  `test/electron-fs.test.ts` runs the real code under Paseo's Electron
  runtime. Get both modules from `process.getBuiltinModule` — a default or
  namespace import of `node:fs` makes Paseo's plugin bundler read every
  export and log `fs.F_OK` deprecation warnings.
- **The quit wait needs `pgrep -a`.** The swap script descends from the
  running Paseo (app -> supervisor -> daemon -> plugin -> script), and macOS
  `pgrep` leaves out its own ancestors unless given `-a`. Without it the wait
  ended at once, the new copy opened while the old Paseo was still quitting,
  and it attached to the old copy's daemon: killing that daemon left the new
  copy stuck on "reconnecting to host". `test/swap.test.ts` runs the real
  check under a binary sitting at the target's executable path.
- **Quitting the app can leave its daemon running.** After a Rebuild &
  restart from stock Paseo, the app exited within ~170 ms of the quit request
  without its usual "stopping captured supervisor" step, so its supervisor and
  daemon (both running from the old bundle) stayed up — the Dock showed
  "Paseo — Running in Background" — and the relaunched copy attached to them.
  The cause inside Paseo is unconfirmed. The swap no longer relies on it:
  once the app is gone it runs the old bundle's own
  `Contents/Resources/bin/paseo daemon stop --timeout 15 --force` before
  moving anything, so the new copy always starts a daemon from its own bundle.
- **The swap script must not inherit `ELECTRON_*` variables.** The plugin
  server inherits the daemon's ELECTRON_RUN_AS_NODE=1, and `open -a` hands
  the caller's environment to the app it launches: a Paseo started that way
  runs as plain Node, finds no script and exits 0 within milliseconds,
  writing nothing to `main.log`. `startSwap` spawns the script with
  `launchEnv(process.env)`, which drops every `ELECTRON_*` key. In the system
  log the failed launch also showed a first-launch `syspolicyd` assessment and
  an AMFI "constraint violation" on `libffmpeg.dylib`; both are harmless and
  appear on successful first launches too.
- **A mask on a scroller changes the glass inside it.** The scroll fades
  (`FADED_SCROLLERS`) use `mask-image`, which makes the element a backdrop
  root: a `backdrop-filter` inside no longer sees the window tint, and message
  bubbles went from alpha 214 to 172 (of 255, tint 0.5). The chat scroller
  redefines `--paseo-frost-fill` with the tint mixed in, which brings back 214
  (only while `frostBlur` is on: with no blur it just darkens them).
  Plugin parts are unaffected: a card's fill has no `backdrop-filter`, a
  floating part blurs over an opaque fill, and both take their colour from
  `:root`. Measure it with a transparent capture
  (`Emulation.setDefaultBackgroundColorOverride`, alpha 0); over an opaque page
  the difference is invisible. Anything sticky at a faded edge fades with it:
  the diff (sticky file header) gets no fade, and better-paseo's table copy
  button (`table-sticky-corner`) sticks below the chat's.
- **A tab row that overflows fades by the same mask, sideways.** Stock lays an
  SVG gradient in `surface0` over each end (`HorizontalScrollBoundaryShades`),
  which `INK_SURFACE0` turns into opaque `surface1`: a dark block on glass, in
  every Panel bars style. The composer's pills (`composer-track-scroll-shade`)
  still have it: a mask there would stop their own blur.
- **The card top bar moves Paseo's top row.** Stock rows are 36px with 28px
  tabs, 2-4px from the panel's edges, so no card fits around them. In card
  mode everything on the top line drops by `TOP_BAR_CARD_GAP` (6), on every
  screen, since `pv.js` moves macOS's window buttons without knowing which one
  shows (it wraps `setWindowButtonPosition`). Title rows, the Explorer's tabs
  and focus mode's tabs drop by padding inside their drag surface: a margin
  outside it leaves a band the window cannot be dragged by. The sidebar's row
  and both sidebar toggles (overlays, not in a row) drop by `TOP_ROW_DROPS`.
  Windows' window buttons (`desktop-window-controls`, drawn by Paseo) stay flush
  with the corner and grow by the gap, so only their icons drop. There the title
  row also holds the Explorer's toggle, and the left sidebar's while that is
  closed. To see that layout on a Mac, make `getDesktopWindowChromeMode` return
  `"custom-windows"` in a test copy's bundle.
  Add anything new on the top line to one of these. Do not select the sidebar's row
  by `sidebar-search`: the phone layout nests it the same way in its bottom bar.
  The setting is `topBar` in code and in the file, "Panel bars" on screen: its
  card also covers `sidebar-footer` and the Commits section. Those two and the
  composer end on one line, `--paseo-bottom-card-gap` above the window's edge.
  The composer's gap is a bundle patch (`COMPOSER_GAP`), as its dock has no
  test id; outside card mode it keeps stock's 16px.
  In card mode the Explorer's rows (`EXPLORER_ROWS`) are rounded and as wide as
  its cards; stock fills them from edge to edge. The PR tab's comments are
  Paseo's own cards and are left alone.
  The diff's file headers are cards too, but Paseo draws them on a canvas. In
  card mode `DIFF_HEADER_CARD` leaves only the text to the canvas and CSS draws
  the card: the fill as a `::before` of the file's box, under the canvas, and
  the border and hover on `[data-diff-header]`, over it. No code may pass
  under the header stuck at the top: a blur let its text through, and a solid
  backing made the header a slab. So `DIFF_CODE_BOX` puts the canvas in a box
  that sticks below that header and clips, and a scroll timeline moves the code
  inside it by a transform. A `clip-path` on a scroll timeline looked right in
  every still, but trailed by a frame while scrolling: scrolling, sticky
  positions and scroll-linked transforms run on the compositor, `clip-path` does
  not. The opacity that switches the header canvases can still trail by a frame.
  Check such rules with a screencast during wheel events. Since 0.23.3 Paseo
  keeps a header at the top until the next one is all the way under it, which
  glass would show as two names; `DIFF_HEADER_PUSH` has the next header push it
  out in card mode, as before. The canvas does not
  repaint on a style switch by itself: the diff's inset changes its width,
  which does it, so do not drop that inset.
  `DIFF_LINE_BLOCKS` has the canvas round each run of added or removed lines
  into one block, instead of stock's box per line.
- **Never put `:has()` on `:root`, `body` or `#root`.** Any element with a
  `data-testid` that comes or goes then restyles the whole page: one such rule
  made a menu restyle 11,550 elements twice (stock: 22) and took its opening
  from 5 ms to 40 ms (0.15.2 to 0.15.5). Have `pv.js` set an attribute on
  `<html>` instead, as `data-pv-window-buttons` does. To check, trace a menu
  opening with `disabled-by-default-devtools.timeline.invalidationTracking` and
  read `elementCount` on `UpdateLayoutTree`.
- **Paseo sizes tabs from the panel's width, not the row's**
  (`computeWorkspaceTabLayout`, fed `availableWidth` or `tabRailWidth`), so an
  inset added around a tab row pushes the end of its "+" under the scroller's
  clip: 6px of 28 in the Explorer on Windows, 4-6px in a full main row on any
  OS (0.15.0). In card mode the empty padding after the "+" gives way first,
  then the tabs (`FITTED_TABS`), and on Windows the Explorer's row drops its
  right inset, since the window buttons already have their width reserved.
  Rows that overflow drop the inline "+" and scroll as in stock.
- **Two kinds of element draw the sidebars' edges** (`sidebarEdge`, "Sidebar edges").
  Since 0.23.0 the left sidebar's and the Explorer's are lines laid over the
  panel, `dock-divider-right` and `dock-divider-left`; the left sidebar keeps a
  transparent right border under its line. Settings' is still the right border
  of `settings-sidebar`. The shade is a background of the sidebar, so it paints under the content
  and ends at the edge: both panels that hold a sidebar clip, and a shade that
  reached past the Explorer's edge would paint over the chat.
- **RPC names must be lowercase** — see above; `defineRpc` throws otherwise.
- **Theme tokens differ from Paseo's internal names** — see above; map by
  position (`buildDarkSemanticColors`'s own order), not by matching names.
- **Each connected host evaluates its own client installation in one
  renderer.** With the app connected to two daemons (say a Mac and a Windows
  PC), Paseo runs `index.client.tsx` once per host in the same document, and
  each installation's `client.rpc` goes to its own host. Client code that
  wrote per-device state into the document (the old `client/live-settings.ts`
  set `--paseo-tint`, `--paseo-pane-bg` and the new-tab flag) let the last
  host to answer win: the Windows PC's tint and pane glass landed on the Mac.
  The SDK doesn't say which host is local, so client code must never write
  per-device state into the document; `pv.js` applies it from the device's
  own settings file instead.
- **`fs.watch` arming race in `pv.js`.** The settings-file watcher is
  debounced (50 ms) and set up once at load; a settings write that lands in
  the narrow window before the watcher is armed is missed until the *next*
  write. The test covering this makes the race practically unobservable by
  reissuing the write every 200 ms and polling the effect every 20 ms
  against a 2 s deadline, instead of relying on the very first write landing.
- **The swap `mv` needs a rollback, not just a check.** An early version
  checked the first `mv` but not the second — a failed staging→target move
  after the old bundle was already trashed left no app at all. Both `mv`s
  are checked and the second failure re-`mv`s `$TRASHED` back into place.
- **Blur targets nothing until the window is shown.** Paseo creates its
  `BrowserWindow` with `show: false` and reveals it on `ready-to-show`; an
  NSWindow that has never been ordered on screen has no window-server number
  yet, so a blur call issued from `browser-window-created` targets nothing.
  `pv.js` re-applies (`apply(win)`) on the window's own `'show'` event, not
  just at creation.
- **A transparent window gets square corners in the window server.** On
  macOS 27 (observed on 27.0.1), AppKit clips a transparent window's content
  at the system radius (16 pt) itself, but because its corner mask does not
  define the shadow shape (`-[NSWindow _cornerMaskShouldDefineShadow]` is
  `NO` for a clear background), the pre-commit flush sends the window server
  a corner radius of 0. The background blur and the window outline follow
  the window server's shape, so glass showed past the rounded content: a
  square glass corner, or a dark outline with a smaller radius than the
  content. Stock Paseo (opaque) reports radii `16,16,16,16` from
  `SLSWindowIteratorGetCornerRadii`; the patched window reported `0,0,0,0`.
  Setting the radius once is not enough: AppKit recomputes the mask through
  `-[NSWindow _cornerMaskChanged]` on every appearance change (Paseo's theme,
  macOS auto light/dark) and around native fullscreen, and writes 0 again.
  That is why a relaunch "fixed" it for a while. `matchCorners` adds a
  `_cornerMaskShouldDefineShadow` returning `YES` to the window's class and
  calls `_cornerMaskChanged`, so AppKit itself sends 16 on every recompute.
  Both selectors are checked with `respondsToSelector:` first; if a future
  macOS drops them, `matchCorners` returns `false` and does nothing.
- **`runningBundle` must walk to the outermost `.app`.** The daemon's own
  `execPath` resolves inside
  `…/Paseo-Vibrancy.app/Contents/Frameworks/Paseo Helper.app/Contents/MacOS/Paseo Helper`
  — two `.app` segments. `runningBundle` takes the *first* `.app` boundary
  from the root, landing on `Paseo-Vibrancy.app`, not the nested helper.
  Outside the daemon (e.g. a throwaway smoke script run under plain `node`),
  `process.execPath` has no `.app` segment at all and `runningBundle` returns
  `null` — pass `version` explicitly to `build()` in that case.
- **Plugin RPCs time out at 30 s.** A `vibrancy.build` call that awaited the
  actual build (rebuild ~21.5 s at the time, ~4.5 s now; Update well over a
  minute) routinely got killed by Paseo's daemon mid-build with no way to
  recover the result — see "Build is asynchronous" above.
- **Quit-wait must track the *running* exe, not just the target's.**
  Bootstrapping from stock `/Applications/Paseo.app`, `Paseo-Vibrancy.app`
  (the swap target) was never running, so a wait that only polled the
  target's executable ended immediately while stock Paseo was still
  quitting and holding the shared userData lock — see "Swap and restart"
  above for the `runningExe` fix.
- **Each anchor has one shape, the newest release's, and a missing one is
  MISSED.** Entries match the 0.21.0 bundle (every patch applies to it). The
  floor stays 0.20.0 one release behind the tables: a 0.20.x build misses five
  cosmetic patches (the four selection and page-hover glasses, the labels
  line), but a plugin whose floor the running copy fails is not loaded, and
  the Vibrancy copy's own updater is disabled, so raising the floor with the
  tables would strand 0.20.x users with no way to update. Raise it once
  the release that needs it has shipped. The 0.19 shapes are gone, and 0.19.3
  misses eight patches, the window chrome repaint among them. There is no
  "absent" note: the `requires` marker that told a bundle without a patch's
  subject from one whose anchor had moved went with the 0.18 floor
  (`terminalDefaultColorsFromTheme`, `runPluginClientBundle`).
- **Paseo 0.20.0 splits the renderer and derives the page's own hover and
  selection.** The bundle index.html loads is one of 25 `.js` chunks; the
  terminal pane (xterm, its constructor options and the font sync) loads
  from `terminal-pane-*.js`, and its module imports read `r(d[N])` rather
  than a bound name. `rendererFiles` lists the entry first and every other
  chunk after it; `patchRendererChunks` patches them as one text (so each
  expected count spans the whole renderer) and writes back only the chunks
  that changed. The entry keeps the prepended helpers: the runtime and
  `__common` chunks load before it, but every chunk only registers Metro
  module factories, which run once the entry requires them. The `.br`/`.gz`
  copies beside each chunk are left stock: only the
  daemon's web UI serves them; the desktop window reads the plain `.js`
  through `net.fetch` on a file URL. The theme factories add `surfaceHover`
  and `surfaceSelected` (`derivePageSurfaceStates` on `surface0`, opaque),
  which hovered, pressed and selected rows, workspace tabs (`tabFill` keys
  are now `surfaceHover`/`surfaceSelected`), the combobox, the expanded tool
  call, the diff's active header, scrims and row masks read where 0.19 read
  `surface1`/`surface2`. `SELECTION_FILLS` makes hover the factory's
  `interactionHighlight` and glasses the selection like the sidebar's.
  `surfaceWorkspace` is now followed by `surfaceSegmentThumb`, and the
  window chrome push carries `appearance` before `trafficLightOffsetY`.
  Missed in the 0.8.0 build of 0.20.0, the content pane stayed opaque
  (`rgb(30, 33, 32)` behind the chat). Verified in isolated stock, 0.8.0-built
  and fixed builds of 0.20.0 over CDP: the pane reads `rgba(30, 33, 32, 0)`,
  the focused tab `rgba(67, 70, 69, 0.8)`, a hovered project row
  `rgba(255, 255, 255, 0.08)`, and no large opaque surface remains.
  Those checks were in dark mode only: the light factory sets
  `surfaceWorkspace` from `surface0`, not `surface1`, so the pane and the
  Explorer stayed solid white in light mode until 0.13.0. A surface patch must
  hit both factories (`expect: 2`), and a new Paseo is checked in both modes.
- **Idle frame rate is Paseo's own.** Paseo 0.19 runs the status ring, synced
  loader and tool-call shimmer as Web Animations stepped on a shared 30
  frames/s grid (`INDICATOR_STEP_MS`, upstream #11456, #11474, #11564), and
  holds them while the panel is hidden or the app is in the background. This
  plugin patched them on 0.18 and no longer does. Measured 2026-12-03 on the
  M5 Mac (two hidden isolated 0.19.0-beta.1 instances, one agent running): a
  75 ms step instead of the stock 33.3 ms took 16.3-17.6% CPU per instance to
  11.8-12.8% and 37.5 frames/s to 20.8; the owner kept upstream's step.
- **A sidebar row's controls sit over the end of its title and counts**: the
  kebab, the archive button left of it on hover (upstream #8904), the
  archiving spinner, and the shortcut number while the modifier is held.
  Stock covers what is under them with an opaque scrim (an opaque chip for
  the number); both are clear here. So `ROW_TITLE_CSS` fades the title with a
  `mask-image` measured from the title row's end (`100cqw`, so that row is an
  inline-size container): 48px clear for archive plus kebab, 22px for one
  control. The diff stat, timestamp, waiting and heartbeat counts go to
  opacity 0, so nothing reflows. `ARCHIVE_HIDES_STAT` hides the stat in the
  resolver too: its test id is new in 0.22.4. Docked shell with a mouse only:
  otherwise the kebab always shows and Paseo keeps an 18px slot for it. The
  number has no test id; `ROW_SHORTCUT` adds one. With a row's menu open and the pointer off the row, the kebab
  shows without the archive button. This replaced a constant 22px gutter that
  missed the 26px archive button, so the "…" touched its icon (0.15.0).
- **Paseo derives the sidebar selection** (`surfaceSidebarSelected ??
  derived.selected`; upstream #9579). The dark and light theme factories are
  told apart by the scheme their `deriveSurfaceStates` call names. Dark
  glasses `surface3` at 0.8, since the derived dark selection sits next to
  `surface2` (oxocarbon #29292a against #262626). The factory can't tell a
  theme's declared selection from the derived one (the plugin-theme builder
  passes `sidebarSelected ?? derived.selected`), so a dark plugin theme that
  declares `sidebarSelected` is overridden too; light glasses its own
  selection at 0.8. The labels rewrite (`LABELS_LINE`) maps every item but
  labels into the meta row, keeps the plugin items on it, and adds one
  leading labels row under it.
- **The diff canvas scrolls by drawing itself back shifted.** Its canvas is
  three viewports tall and moves when the scroll nears an edge. To keep the
  rows still in view it copies itself to a scratch canvas (`"copy"`) and
  draws them back shifted on its own context, which is still `source-over`;
  only the exposed strip is repainted. Opaque rows hide the old pixels. Glass
  rows stack on them, so long diffs showed overlapping ghost text after
  scrolling. `DIFF_SCROLL_CLEAR` clears the canvas before that draw. The
  scroll code is byte-identical in stock 0.13.0 and 0.16.0-beta.1. Verified
  in an isolated 0.16.0-beta.1 copy over CDP: after scrolling a 2000-line
  diff in 80 px steps, the 0.5.1 build's rows overlap and the patched build's
  screenshot matches one taken with the canvas cleared by hand at runtime.
- **The client's SDK imports must exist on the oldest supported host.** The
  plugin client runs against the host Paseo's own SDK modules, so the
  devDependency is pinned to the SDK of the `requirements.paseo` floor
  (0.20.0 today). Import UI from `@getpaseo/plugin/client/ui`; the deprecated
  `client/react-native` entry re-exports it and goes after 2027-04-20.
- **Plugins get the transparent `surface0` too.** A plugin's theme is
  Paseo's, so a plugin panel filled with `surface0` goes clear under
  SURFACE_PATCHES, and the role-based floating-surfaces rules only rescue
  panels that carry a role. better-paseo (RoundRedDot/better-paseo) fills its
  menus, hover preview, tooltips and floating controls with `surface0` and no
  role, so FLOATING_SURFACES_CSS has a block for it keyed on its test ids
  (RN-web renders `testID` as `data-testid`), three accessible names, and the
  name tooltip's top-layer `[popover]` (Paseo 0.16 opens none of its own).
  Its selection bar lives in a shadow root: the fill goes through its
  `--bc-bar-bg` variable (an `!important` sheet rule beats the inline
  `setProperty`) and the blur on the host. Its details panel sets
  `app-region: no-drag !important` inline, which no sheet rule overrides.
  Measured over CDP in an isolated Paseo-Vibrancy 0.16.0 with better-paseo
  cb7cf63: the Workspace dropdown, card menu and submenu, hover preview,
  name tooltip, board tip, card hint, table copy control, selection bar,
  floating board sidebar and floating details panel went from
  `rgba(24, 27, 26, 0)` with no backdrop filter to the overlay fill with
  `blur(24px) saturate(1.4)`. A new better-paseo surface needs a hook added
  here; ask upstream for a test id before reaching for structure.
  The wide-window form of that panel, `details-side` (a full-height panel docked
  at the right of the chat, 429px at 1512px, opened from a "Work" or "Edited
  files / View changes" row), was missing from the list: it painted `surface0`
  at alpha 0, so the composer, header buttons and text continued underneath it.
  The panel overlays the chat in stock better-paseo too (the timeline re-centres
  left of it, the composer does not move and is covered by the opaque fill), so
  only the fill was ours. Measured over CDP in an isolated stock and patched
  0.18.2 at 1512x900 with better-paseo 1.8.0 (the Vibrancy client plugin not
  loaded): identical geometry (`1083,0 429x900`), `rgb(24, 27, 26)` against
  `rgba(24, 27, 26, 0)`; with the hook, `color(srgb … / 0.6)` and
  `blur(24px) saturate(1.4) url(#paseo-vibrancy-solid-backdrop)`.
- **better-paseo 1.8.0 surface audit (0.18.2).** Every surface better-paseo
  draws was read from its bundle (the client bundle and the lazily loaded
  Tasks chunk, both minified in `index.client.ts` and `server/tasks-chunk.ts`)
  and the reachable ones were exercised in isolated stock and patched 0.18.2
  instances at 1512x900 (some at 1512x520, 1000x800, 700x800, 390x800). The
  quickest sweep is a CDP pass over every element whose computed background
  is `rgba(24, 27, 26, 0)` (a cleared `surface0` painter has that colour,
  not `rgba(0, 0, 0, 0)`), in open shadow roots too, reporting those that are
  fixed, sticky, in the top layer or have page text under them.
  Six more surfaces were see-through and are now hooked in
  FLOATING_SURFACES_CSS, each measured as stock `rgb(24, 27, 26)`, patched
  `rgba(24, 27, 26, 0)` with no backdrop filter, and fixed
  `color(srgb … / 0.6)` with `blur(24px) saturate(1.4)` and the solid
  backdrop. The link and file hover card (`[data-bclinkcard]`) is a
  top-layer shadow-root card (`.card`, `role="dialog"`) that fills from
  `--bg` on its host, so the hook overrides `--bg` and puts the blur on the
  host (host and card both 340x113); the chat text ran across the file card.
  Its buttons' tooltips are `::after` pseudo-elements in the shadow root
  that read the same `--bg`, so they get the fill but no blur.
  `work-step-sticky-fill` is the Work panel's sticky step header: its
  opacity is driven from the scroll position, and at `scrollTop` 330 it sat
  at y=106 with the step's text scrolling under a clear fill.
  `timeline-image-expand` is the 30x30 button in an image's corner (an empty
  outline over the image), hooked `:not(:active)` like the other buttons.
  `preview-line-numbers` is a sticky left gutter only when the preview is
  unwrapped (Do not wrap lines, or `previewWrap` off); wrapped it paints
  nothing, so the hook keys on the inline `position: sticky` and code that
  scrolled sideways no longer overprints the numbers. The settings page's
  "Open files with" select list (a `[popover]` wrapper, then an absolute
  card holding a `radiogroup`) and its translation language picker (a
  `[popover]` that is the card itself, with a search input) have no test id
  and are matched by that shape; ask upstream for ids.
  Checked and left alone: the selection bar and its translation panel (the
  same shadow-root host as the bar, so the `--bc-bar-bg` hook covers it), the
  table copy control and the cell selection menu (the hooked row covers the
  clear frame around it), the details panel chrome and filter rows (in-flow
  above the scroll body, inside the glass panel), `footer-panel-titlebar`
  (paints `surface1`, opaque), `markdown-table-frame` (paints nothing), the
  Tasks board lanes, cards and inline sidebar (on the window glass, nothing
  under them), board menus (`menu-panel`), the Codex follow-up chips and
  translate buttons (in-flow). `markdown-block-menu` and the block selection
  are native-only (the web renderer never mounts them), and the reasoning
  block's sticky header needs `useTimelineStickyHeader`, which Paseo 0.18.2
  does not export. Not exercised: the menus that better-paseo gives their own
  test id instead of `menu-panel` (`details-copy-menu`, `details-row-menu`,
  `reply-block-menu`, `task-card-menu`), the phone filter sheet's sticky
  section headers, permission and question cards, and the Codex writing
  block (its selected tab label is painted `surface0`, which would be
  invisible on the `foreground` pill).
- **A blurred backdrop in a see-through page leaks the unblurred content.**
  The page under a popup is itself translucent (the body wash is
  `--paseo-tint`), so the blurred backdrop keeps that alpha, and Chromium
  draws the filtered backdrop source-over the unblurred pixels instead of
  replacing them. Crisp text behind every glass popup stayed readable at
  about `(1 - tint) * (1 - fill)`: with the user's tint 0.6 and the 0.6
  overlay fill, 0.16. A fixed probe `div` with only `blur(24px)` showed the
  same over plain chat text; over an opaque surface (the user bubble) the
  blur hid it. This is what the user reported as see-through Turn details
  (its even rows paint `surface0`, alpha 0, so they showed the leak; its odd
  rows paint an opaque `surface1`) and a see-through tool hover preview.
  Both already had the overlay fill and blur. Every floating-surface
  backdrop filter (the CSS rules and the annotate card, toast and
  autocomplete list bundle patches) now ends on
  `url(#paseo-vibrancy-solid-backdrop)`, an SVG filter injected at the top
  of `<body>` (`SOLID_BACKDROP_SVG`; a backdrop filter can only reference a
  filter in its own document). It lays the blurred backdrop over an
  `feFlood` of `var(--colors-surface1)` with `feComposite operator="over"`,
  so nothing unblurred is left under the fill. The flood is the wash's own
  colour, not black: forcing alpha to 1 with `feFuncA` turned the clear
  window pixels black and would grey a light theme's popups. `flood-color`
  is a style property, so it follows a theme switch live: Dark to Light
  moved it from `rgb(30, 33, 32)` to `rgb(250, 250, 250)` without a reload.
  Trade-off: the window material does not show through such a surface, so
  a popup on it looks like a flat slab beside the glass around it. Since
  0.15.5 a page script (`server/popup-cut.ts`) cuts an open popup's shape
  out of everything it covers with `clip-path`, and the cut popup drops the
  filter for a 40% fill: nothing sharp is left below it, only the glass.
  It handles popups in a portal or the top layer, better-paseo's
  `menu-panel` and the composer's list. Others in `#root` (its inline
  hover previews), a window-sized surface (the command palette) and a
  popup with `pointer-events: none` (tooltips) stay on the solid backdrop:
  a hole takes no clicks, so the button under a tooltip would lose them. Two
  holes in one even-odd path cancel out where they overlap (a picker over
  its dialog), so each overlap is drawn as one more piece. A
  hole in an ancestor does not clip a top-layer popover inside it, but one in
  the popover itself empties it. better-paseo puts its selection bar and link
  card right under `<body>`, so open popovers are left out of the body's
  children and go by the order they opened: only those below the popup are
  covered. To bring the bar up in a test, drag over text
  inside `[data-bcselection]`; a reply with a genui card has none.
  `clip-path` makes an
  element a backdrop root, like a mask, so the frosted composer parts in a
  cut element get the tint mixed in; name those parts, since a variable set on
  `#root` restyles the whole app. (Marking them from the script missed a
  composer that mounted while a popup was open.) The hole is a paused
  animation (`el.animate`), not an inline style: a change to an element's
  `style` attribute restyles everything inside that a `[style*=…] …` rule could
  match, about 1,250 elements here. Popups inside `#root` announce themselves
  with an empty animation (`popupSeenRule`), as polling for them after every
  key cost as much as all of stock's typing.
  The `frostBlur` setting turns the in-pane blur off live, through
  `data-pv-frost-blur` on `<html>`. With it off, chat text shows through
  whatever floats over it: the scroll-to-bottom button turns solid
  (`--paseo-frost-float-fill`), and the chat's own mask ends above the pills
  (`--paseo-scroll-clear`), so they keep the message box's fill. The chat
  carries `data-pv-under-pills` when Paseo reserves room for the pills, which
  an open chat does even with none showing. Any `:has()` on an element that
  holds the chat costs about 100 ms of style work in eight long scrolls
  (200 to 300), however it is written. Compare fresh page loads: deleting the
  rule from a live page keeps the cost and hides it.
  In-pane frost and glass are unchanged. The diff's sticky file
  header canvas is in-pane too, so it keeps plain `GLASS_BLUR`
  (`blur(24px) saturate(1.4)`, no flood): the code scrolling under it stays
  faintly visible, as before. Raising the fill instead of flooding still leaked
  faintly at 0.85. Measured with a CDP sweep of every floating
  root (fixed, z-indexed, top layer, floating roles, open shadow roots) in
  an isolated Paseo-Vibrancy 0.16.0 with better-paseo 1.6.0 (c85f2412) and
  the user's `paseo-vibrancy.json` (tint 0.6), on the Dark theme: Turn
  details (`toolbar-details-frame`), hover preview inline and maximized
  (`hover-preview`), the selection bar, the composer autocomplete, Paseo's
  combobox popups, context-window card, workspace hover card and command
  palette, and the menus (workspace header, split pane, attach, commit,
  sidebar display, workspace and project kebabs, hosts, help, tab context,
  new tab) went from leak 0.16 to 0. On Light, Turn details, the hover
  preview, the name tooltip and the workspace header menu measured 0 with
  no grey cast. better-paseo's name tooltip in its inline slot (no
  `[popover]`, so the existing hook missed it) had no glass at all
  (`rgba(24, 27, 26, 0)`, no filter, leak 1); it is now hooked as the
  lone-text bubble after its `[role="button"]`/`[role="img"]` inside
  `[data-bcroot]` that carries an inline `box-shadow`. That last part is
  what keeps in-pane content out: an opened prose system card
  (`system-card.tsx`, a `DisclosureHeader` with `role="button"`, then
  `FadeIn` > body > one `Text`) has the same shape and took the overlay
  fill and solid flood until it was added. The tooltip bubble's look comes
  from `tooltipLook` (`toolbar-button.tsx`), a plain style object that
  RN-web writes inline, while the card body's styles come from
  `StyleSheet.create` and render as classes. The slot's `position:
  absolute`, `z-index: 10` and `pointer-events: none` would say "floating"
  more directly, but RN-web renders them as atomic class names only, which
  no rule should key on. Measured over CDP: the Copy reply and start time
  tooltips kept the overlay fill and the flooded blur, and the card body
  went back to its stock `rgba(0, 0, 0, 0)` with no filter (its slab, the
  `FadeIn`, stays `rgb(30, 33, 32)`). Testing note: Chromium caches the
  renderer bundle by its hashed name, so after rewriting a copy's bundle in
  place reload with `Page.reload({ ignoreCache: true })`, or the old inline
  styles stay.
- **Privacy grants follow the designated requirement, not the bundle id.**
  TCC stores the granting app's designated requirement (DR) with the grant
  and checks the running app against it. A plain ad-hoc signature's DR is
  its cdhash, so every rebuild invalidated the grant. The copy and stock
  Paseo share `sh.paseo.desktop`, so there is one record, and toggling it in
  System Settings kept the requirement already stored: the unified log
  showed
  `tccd: Failed to match existing code requirement for subject sh.paseo.desktop and service kTCCServiceScreenCapture`,
  with the stored requirement being stock Paseo's Developer ID one
  (`anchor apple generic … leaf[subject.OU] = "99ZMJMKU9Y"`). The build now
  re-signs the outer bundle with `designated => identifier "sh.paseo.desktop"`,
  which stays the same across rebuilds and which stock Paseo also satisfies
  (`codesign --verify -R='identifier "sh.paseo.desktop"'` passes on it);
  the accepted cost is that any ad-hoc app claiming that id matches the
  grant. A second cost: Squirrel.Mac accepts an update that satisfies the
  running app's DR, and a Developer ID-signed stock Paseo update does. Only
  its installer failing to start in the re-signed bundle keeps such an update
  from replacing the copy, so `pv.js` switches the updater off.
  `codesign --deep -r=…` is wrong here: it stamps the outer identifier onto
  the helpers (`sh.paseo.desktop.helper`, …) and
  `codesign --verify --deep --strict` then fails with "nested code is
  modified or invalid". A record created before this change still holds the
  old requirement, so it has to be removed (System Settings `−`, or
  `tccutil reset ScreenCapture sh.paseo.desktop`) and granted once more.
  Whether TCC then honours the grant across rebuilds is not yet confirmed
  on a real reset and regrant.

## Plugin looks (better-paseo, genui)

One table, `shared/plugin-looks.ts` (plugin, part key, label, kind, modes, default), drives the settings schema,
the attributes `pv.js` sets on `<html>` (`data-pv-<plugin>` on/off, `data-pv-<plugin>-<part>` the mode, and
`data-pv-device`), the generated stylesheet (`server/plugin-looks-css.ts`, `<style id="paseo-vibrancy-plugin-looks">`)
and the two plugin tabs of the settings page. Two mechanisms:

- **Style rules.** better-paseo's six floating groups (menus, hover cards, selection bar, details panel, board tips,
  buttons over content) are the old FLOATING_SURFACES_CSS hooks split by part. The default mode's gate matches
  "no other mode", so the look holds before `pv.js` has set anything. This build clears `surface0`, the colour
  better-paseo fills those surfaces from, so a floating part that is not glass (Solid) and every one with the
  plugin's switch off get `var(--paseo-wash-base)` with no blur (`--bg` / `--bc-bar-bg` on the two shadow hosts);
  `solidFloatingGates` names those two gates. In-flow parts define `--pv-<plugin>-<part>`
  (`var(--paseo-frost-fill)` for glass, `transparent` plus `-border` for genui's borderless card).
- **Folded text.** better-paseo folds a long thought and a rendered markdown fence (`FoldedText`) under a gradient of
  the card's own colour, `surfaceCode`, which is opaque, and its "Show all" button takes that colour for its hover.
  On a glass card the gradient reads as a dark stripe. In glass (`FOLDED_PARTS` in `server/plugin-looks-css.ts`: code
  blocks, thoughts) the gradient is hidden and the clipped text fades through `mask-image`, the last `1/lines` of the
  clip (the fade is one line tall, the clip `lines` lines: 10 for a fence, 4 for a thought); the button's hover takes
  `--paseo-glass-fill`. The rules find the fold by the test ids its id gets (`-text` holding `-measure` then
  `-fade`, then `-more`) and the card by `[style*="var(--pv-better-paseo-<part>,"]` on its inline fill, so they
  match only a card drawn through that part's variable, and `:has()` keeps the mask off an unfolded block. The
  lever checks the four test ids (`STYLE_HOOKS`). Codex writing cards (a `surface0` gradient) are not covered and were not
  seen on screen.
- **Source patches.** `PLUGIN_BUNDLE_HOOK` rewrites Paseo 0.19's `runPluginClientBundle` to run
  `__paseoPluginSource(pluginId, source)` first. The prefix (`server/plugin-source.ts`, prepended last) holds the
  tables from `server/plugin-patches.ts` and the helpers the replacements call with numeric part ids. An entry that
  misses or miscounts is skipped; a throw returns the source untouched. Results land in
  `globalThis.__paseoPluginPatches[plugin][part]`: `applied`, `partial`, `missed`, or `skipped` (plugin off at load).
  Replacements have no quotes or backslashes: better-paseo's code sits inside a string literal that Paseo re-quotes.
  better-paseo: `timelineCard:!0` at two sites becomes `__paseoPluginCard(id)` (false when flat, else the part id),
  and the shared `timelineCardSurface(tokens)` takes the part id as a second argument and fills through the part's
  variable. genui keeps identifiers, so a component that reads `useUiRuntime()` gets a runtime whose `surface1` and
  `surface2` resolve through its part's variable (`__paseoPluginRuntime`); one that takes `theme` as a parameter
  rebinds it (`__paseoPluginTheme`). Stock on purpose: ErrorLine, LoadingPlaceholder (status lines), the Gallery
  screen. Charts read their theme through `usePlotRuntime()` since genui 0.4, patched the same way. The diagram
  pop-out is genui's own React Native `Modal` since 0.4, which the floating-surface rule for dialogs makes glass.
  better-paseo 1.10 computes the tool card flag as `timelineCard && !indicator`, which passes `true` on instead of
  the part id, so the operands are swapped. It also dropped the notice card: notices are a fill (Solid or Glass).
  `check-plugin-patches.mjs` prints `UNCLAIMED card surface` for a better-paseo card no part claims.
  Since better-paseo 1.11 the tool row's `data` is an expression (`a.length===1?a[0]:b`), so the tool card anchor
  takes anything up to `previewKey`. A miss there leaves tool calls as solid cards whatever the setting.
  Tool output also covers a flat tool call's body, which stock fills with `row.outputBg` (the shell output of the
  default flat look; `!timelineCard&&{backgroundColor:…}`), and clears the fade `AgentMarkdown` draws over a folded
  subagent body in the same colour (`__paseoPluginClear`: transparent in glass, the colour otherwise). The body shows
  in glass on screen; the fade was not seen, since no subagent body was in the test timeline.
- **The screen's statuses** come from this page's global, so they depend on how `data-pv-device` relates to the
  token `vibrancy.status` reports for its host (`pageRelation`). `pv.js` makes that token once, random, in
  `paseo-vibrancy-device` beside the settings file (`server/device.ts`); the daemon reads the same file, so a
  hostname change does not break the match. Equal: the page is the host's, statuses show, and Reload is offered. No
  attribute (a build older than the token): "Rebuild to apply" while the host's build needs a rebuild. Another
  token: nothing, since the global would describe another device. A host page with no global at all means the
  build's plugin hook missed, which a rebuild does not fix.
  A host page whose report has no entry for a plugin means the plugin is installed but not loaded in this app: its
  Restyle switch says so once and its rows show no status.
- **Plugins are trusted per device.** A plugin whose "app code is blocked here" (Settings > Plugins > the plugin >
  Allow on this device) is never evaluated, so the transform never sees it. better-paseo hands `ui`/`app` fences to
  genui only with its own "Let genui render interactive replies" on.
- **Checking a plugin release:** `node scripts/check-plugin-patches.mjs` compiles the installed plugin as Paseo 0.19
  does, applies the real transform, and prints every part and patch with hit counts (and whether the patched source
  still parses, and which genui components paint a surface but are in no part). `--cut <file>` writes the excerpts
  `test/fixtures/plugins/` holds.

## Verifying a build outside the GUI

There is no CLI RPC for `vibrancy.build`. To drive a real build without
restarting Paseo (e.g. after installing/reloading the plugin), import
`createHandlers` from `index.server.ts` in a throwaway Node script and call
`await handlers.build({ version, restart: false })` with no injected deps —
it uses the real filesystem/network defaults (`~/Library/Caches/paseo-vibrancy/`,
`~/Applications/.Paseo-Vibrancy.staging.app`). `build()` itself resolves as
soon as the job is queued (see "Build is asynchronous" above);
`await handlers.queue.whenIdle()` afterward to wait for the real build to
finish, then read `(await handlers.status()).lastReport`/`lastError`. A
clean build reports zero `lastReport` lines starting with `MISSED`,
`lastError` is `null`, and
`codesign --verify --deep --strict ~/Applications/.Paseo-Vibrancy.staging.app`
exits 0.

A stylesheet change needs no build: run the installed copy isolated (see
the Windows testing notes; on macOS `PASEO_HOME=… PASEO_ELECTRON_USER_DATA_DIR=…
~/Applications/Paseo-Vibrancy.app/Contents/MacOS/Paseo --remote-debugging-port=…`)
and replace the text of `#paseo-vibrancy-floating-surfaces` over CDP. Plugins
load only with top-level `"pluginsEnabled": true` in the isolated
`config.json`. `paseo run --home <PASEO_HOME>` from inside a Paseo agent
needs `PASEO_AGENT_ID` and `PASEO_WORKSPACE_ID` unset, or it targets the
caller's workspace on the other daemon. Electron serves no
`Browser.setWindowBounds`; `Emulation.setDeviceMetricsOverride` sets the
layout width instead.

The settings screen is client code, which the daemon compiles once when it
starts: reloading the page keeps the old screen, so restart the isolated
instance after each change. `open -n -g -j --env PASEO_HOME=… --env
PASEO_ELECTRON_USER_DATA_DIR=… ~/Applications/Paseo-Vibrancy.app --args
--remote-debugging-port=…` starts it hidden, and CDP screenshots still render.
The settings page is
`paseo://app/settings/hosts/<server id>/plugins/paseo-vibrancy/appearance`.
Range inputs take a value through `HTMLInputElement`'s value setter followed
by an `input` event, which React picks up.

With two or more hosts, Paseo 0.23 puts a plugin's settings in a card
(`plugin-settings-<serverId>`) with a 304px Hosts column beside it, so the page
is 362px narrower than with one host (34 of it the card). The card's `overflow: hidden` also stops
the preview's `position: sticky`; `client/sticky-in-host.ts` turns it into
`clip`. Check the settings page with a second host as well as with one.

The Preview card draws with plain DOM elements inside React Native Web. That
gives it `backdrop-filter`, radial and repeating gradients and
`position: sticky`, none of which React Native's style types offer. It is web
only, so VibrancyScreen mounts it only in the two-column layout. Paseo gives every element its interface font unless it or an ancestor has `data-pmono`, so each monospace sample carries that attribute.

## Windows (since the `feature/windows-support` port, Paseo 0.12.0)

Verified on Windows 11 build 26300 against Paseo 0.12.0 x64; the whole
Install → Rebuild & restart → copy launches → live settings flow ran end to
end in an isolated instance.

| Topic | Fact |
| --- | --- |
| Platform switch | `shared/platform.ts` `HOST_PLATFORM` is `process.platform`, meaningful on the server only. The client can run on another device than the host (browser, phone), so it takes the host's OS from `vibrancy.status.platform` for the material list and the blur-radius row, and the RPC settings schema accepts both OSes' materials. Everything platform-specific on the server takes an optional `platform` argument defaulting to `HOST_PLATFORM`, so tests can drive the other OS's branch. |
| Install layout | `server/layout.ts`: the install is the folder holding `Paseo.exe`; `resources/` replaces `Contents/Resources`. Every Paseo process (app, daemon, plugin server) runs `Paseo.exe`, so `runningBundle` is just its folder. |
| Version | No Info.plist: `appVersion` reads `package.json` out of `resources/app.asar` by parsing the asar header (16-byte prefix, header JSON length at byte 12, file data at `8 + headerSize + offset`). |
| Release asset | `Paseo-Setup-<v>-{x64,arm64}.zip`, its root is the install itself. No yml lists it; the GitHub API's `assets[].digest` (`sha256:<hex>`) and `size` are the only integrity check, and there is no identity check (builds are unsigned). `Release` carries `algorithm` + hex `digest` for both platforms. Extract with `%SystemRoot%\System32\tar.exe`, never `tar` from PATH (Git's GNU tar can't read zips). |
| Asar integrity | Windows Electron has no plist hash to update. The build reads the fuse wire (sentinel `dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX`, version byte 1, count, one ASCII byte per fuse) out of `Paseo.exe` and refuses unless `EnableEmbeddedAsarIntegrityValidation` (index 4) is `0`. 0.12.0: `101100011`. |
| Copy | `copyTree` through `original-fs`, so `app.asar` is copied as a file under the daemon's asar-patched fs (`test/electron-fs.test.ts` runs this under the real `Paseo.exe`). No compile or sign step; `buildPlan` drops `verify`, `compile`, `sign` on Windows. |
| Material | `setBackgroundMaterial` (`none`, `acrylic`, `mica`, `tabbed`), default `acrylic`; needs Windows 11 22H2 (build 22621). `assertWindowsBlurSupported` refuses older builds before any download. The registry `ProductName` says "Windows 10" on Windows 11: use the build number. The client hides the blur radius row. A material from the other OS's list parses to this OS's default. |
| Window | `frame: false` (Paseo's own option), **not transparent**. A transparent window loses `WS_THICKFRAME` (electron#47510), so up to 0.4.4 the copy had square corners, no shadow, no Aero Snap or Snap Layouts and a faked maximize. `setBackgroundMaterial` needs no transparency: measured on Paseo 0.15.2 / Electron 44.2 / build 26300, a non-transparent window shows the same Mica, Acrylic and Tabbed pixels as the transparent one, with `GWL_STYLE` `0x14C70000` (thick frame + caption), DWM corner preference 2 (rounded), a shadow, Win+Arrow and drag-to-edge snap, Win+Z flyout, double-click maximize, and no white flash on open. `setBackgroundColor("#00000000")` changed nothing, so `pv.js` never sets a transparent colour; it sets one only for `none` (see Material `none`). The renderer can't make the window opaque: the chrome-payload patch strips `backgroundColor` from `paseo:window:updateChrome`. |
| Maximize | Native (`IsZoomed` true); the auto-hide taskbar still slides up over a maximized window. `pv.js` no longer replaces `maximize`/`isMaximized`. |
| Material `none` | Electron's default window colour is `#FFFFFF`, and `setBackgroundMaterial("none")` puts it back to white even after another colour was set (a material sets it to transparent). The page body is a translucent wash (`--paseo-tint`), so white showed through: (233,233,233) at tint 0.1. `pv.js` sets Paseo's pre-paint colour (`#181B1A` dark / `#ffffff` light, from `nativeTheme`, as stock Paseo's constructor does) after each switch to `none`, never with a material (an opaque colour hides Mica), and pushes `--paseo-tint: 1` to the page so the body is Paseo's `surface1`, which follows Paseo's own theme live. The client disables Tint there. |
| Known, not fixed | The window grows a few pixels per relaunch at 125% (1200×800 → 1202×806 → 1206×811 → 1210×818 DIP). Stock Paseo 0.15.2 grows identically: Electron's `BrowserWindow` constructor never round-trips DIP bounds at fractional scale (`setBounds(want)` returned `want` in 0 of 576 sizes), and Paseo saves the grown `getNormalBounds()`. A pv.js workaround (re-set the saved size after the constructor, before `ready-to-show` or Paseo's `maximize()`, correcting the rounding) held the size over 4 relaunches on a test copy but couples to Paseo's window-state internals; not shipped. Up to 0.4.4 the transparent window didn't grow. |
| Quit | `CloseMainWindow()` on the main `Paseo.exe` quits the whole tree, daemon and plugin server included, within about a second (with `keepRunningAfterQuit` false). |

### Gotchas: starting the swap script on Windows

- **A detached PowerShell does nothing.** Node's `detached: true` is
  `DETACHED_PROCESS`: no console at all, and `powershell.exe` then exits 0
  without running its script. Confirmed with a marker-file script.
- **A detached Node runner pins the folder.** `process.execPath` in the plugin
  server is `Paseo.exe` of the running copy. Running the swap through it makes
  the swap wait on (and be unable to move) its own executable: the quit wait
  timed out with that runner as the one process left.
- **What works:** a non-detached, hidden PowerShell runs `Start-Process
  powershell.exe -WindowStyle Hidden ... -EncodedCommand`. libuv's job object
  has silent breakaway, so the grandchild survives the plugin server and
  Paseo quitting, and it gets a hidden console. Its working directory is the
  temp dir, so it never pins a folder it has to move.
- Paths are passed as PowerShell single-quoted strings (`'` doubled); the
  scripts are tested with apostrophes, spaces and `$(...)` in paths.
- The old copy is renamed aside, staging moved in and the new copy launched
  first; only then come the shell calls, the Start menu shortcut
  `Paseo Vibrancy.lnk` (written only when missing) and the Recycle Bin
  (`Microsoft.VisualBasic.FileIO.FileSystem.DeleteDirectory`). Each runs in a
  `Start-Job` cut off after 15 s: `IWshShortcut.Save()` sometimes wrote the
  file and never returned (about 1 run in 40, more with several at once),
  which used to stop the swap before it relaunched Paseo.

### Testing on Windows

- The agent session itself runs inside stock Paseo, so never quit it. Run a
  test copy isolated: `PASEO_HOME` (a `config.json` with `daemon.listen` on a
  free port) plus `PASEO_ELECTRON_USER_DATA_DIR`, from a folder other than
  `C:\Program Files\Paseo` — the swap closes every process run from the
  running exe's path, which would include the real Paseo if both ran from it.
  The server's default settings file follows `PASEO_ELECTRON_USER_DATA_DIR`.
- `paseo.cmd plugin install <dir> --home <PASEO_HOME>` registers the plugin;
  "Enable plugins" is a switch in Settings > Plugins.
- Launch with `--remote-debugging-port=<port>` to drive the renderer over CDP
  (`/json/list`, `Runtime.evaluate`); the settings screen is
  `paseo://app/settings/hosts/<id>/plugins/paseo-vibrancy/appearance`.
- `npm test` quotes the glob with double quotes: cmd.exe passes single
  quotes through literally, and the run found 0 tests.
- An open `fs.watch` keeps the Windows test process alive after the tests
  finish: `test/main-hook.test.ts` closes the watchers `PV_JS` opens.
