<div align="center">

# paseo-vibrancy

**A frosted-glass Paseo for macOS and Windows, rebuilt and kept up to date from inside the app.**

[![License: MIT](https://img.shields.io/badge/license-MIT-161616?style=flat-square&labelColor=262626)](LICENSE)
[![Paseo](https://img.shields.io/badge/paseo-%E2%89%A50.20.0-161616?style=flat-square&labelColor=262626)](https://paseo.sh)
[![macOS](https://img.shields.io/badge/macOS-Apple%20silicon-161616?style=flat-square&labelColor=262626)](#requirements)
[![Windows](https://img.shields.io/badge/Windows-11%2022H2%2B-161616?style=flat-square&labelColor=262626)](#requirements)

<img src="docs/hero.png" alt="paseo-vibrancy with paseo-oxocarbon: frosted-glass sidebar and main pane over the desktop" width="100%">

</div>

---

Paseo's window is opaque, and Electron gives plugins no way to change that. Paseo-Vibrancy builds a patched copy of Paseo, `~/Applications/Paseo-Vibrancy.app` on macOS or `%LOCALAPPDATA%\Programs\Paseo-Vibrancy` on Windows, with a see-through window and a real background blur. Its own settings screen then tunes the look live.

## Features

- **Live glass**: material, blur radius, tint and main-pane glass, applied without a restart.
- **Light or dark**: keep Paseo in light or dark mode whatever macOS or Windows is set to, glass included.
- **Open files in a new tab**: optionally keep Files and Changes from replacing the focused file tab.
- **Self-updating**: checks Paseo's GitHub releases, verifies each download (against Paseo's Developer ID signature on macOS, against GitHub's checksum on Windows), and rebuilds the copy.
- **Glass all the way through**: selected rows and tabs, hover states, menus, dialogs, tooltips, toasts and the diff view are translucent instead of opaque slabs. Your messages, the composer, its autocomplete and chips, and expanded tool calls share one frosted fill.
- **Workspace labels on their own line**: label chips sit under the branch in the sidebar instead of squeezing it.
- **Soft edges instead of lines**: the lines under the header rows are gone. The chat, the workspace list, the Files and Changes trees and Settings fade out at an edge while there is more to scroll.
- **Readable workspace title**: the workspace header title uses Medium weight instead of stock Paseo's thin Light weight.
- **Looks for better-paseo and Generative UI**: each plugin gets its own tab with a switch and a row per part. Choose card, glass or flat for better-paseo's tool calls and thoughts, and glass or solid for its code blocks, menus and message bubbles and for Generative UI's cards, code, tables and controls.
- **WebHID in browser tabs**: when a page in a Paseo browser tab calls `navigator.hid.requestDevice()`, a native dialog lists the matching devices and only the one you pick is granted. Stock Paseo shows no chooser, so the request finds nothing. On by default; switch it off on the **General** tab.

## Requirements

- macOS on Apple silicon, or Windows 11 22H2 or later
- [Paseo](https://paseo.sh) 0.20.0 or later, with **Settings > Plugins > Enable plugins** on
- macOS: Xcode Command Line Tools (`xcode-select --install`) for the blur radius and the Liquid Glass materials; without them, the Apple vibrancy materials still work

On Windows 10, or Windows 11 before 22H2, the build refuses to run: those versions lack the blur materials.

## Install

In Paseo, open **Settings > Plugins**, paste the source below into **Plugin source** and press **Install plugin**:

```
github:MomePP/paseo-vibrancy
```

Or from a terminal:

```sh
paseo plugin install github:MomePP/paseo-vibrancy
```

## Build your copy

1. Open **Settings > Plugins**, then `...` next to **paseo-vibrancy**, then its **Build** tab. The Command Center's **Update or rebuild Vibrancy** goes there too.
2. Press **Build & restart**, then confirm. It builds the newest Paseo release it has found, or else the version you are running. The build takes under a minute; the first one also downloads Paseo, about 180 MB. Paseo then quits, and the copy opens on its own.
3. From now on, launch **Paseo-Vibrancy** instead of Paseo (on Windows, from the **Paseo Vibrancy** Start menu shortcut). Both share the same data, so only run one at a time.

Rebuilding restarts Paseo's daemon, which interrupts any running agents.

## Settings

Settings are per device: each device's look follows its own settings file, and Vibrancy's settings edit the host picked in the header. If your app is connected to more than one host, changing another host's settings changes that device, not this one.

Vibrancy sits in Paseo's settings as one tab per section: **Appearance**, **Terminal**, **General** and **Build**, then **Better Paseo** and **Generative UI**. Those two tabs show only while that plugin is installed and switched on in Paseo. A tab you switch away from keeps its edits, so you can go back and forth without losing a change. Every tab but Build starts with a row that opens Build when Paseo isn't running the Vibrancy build yet. The Command Center has **Vibrancy settings** (opens Appearance) and **Update or rebuild Vibrancy** (opens Build), and the sidebar's update notice opens Build too.

On a wide desktop or web window, a **Preview** card sits beside the settings of the Appearance, Terminal, Better Paseo and Generative UI tabs and stays in view as you scroll. It draws the sample that matches the tab: a Paseo window with your material, blur, tint and main pane glass over a sample wallpaper; a chat with each better-paseo part in the look you picked, and a menu standing for the floating part you last changed; a Generative UI card with its panels, code, table, inputs, badges, callout, app block and queue pill; or a terminal with your font, size, line height, weights, cursor, padding and colours, including the values your Ghostty config sets, before you rebuild. A system material is drawn as an approximate blur.

### Appearance

Applied live on that host's device, without a restart. The first build after updating the plugin is needed to carry the hook that applies tint and main pane glass.

| Control | Range | Default | Effect |
| --- | --- | --- | --- |
| Light or dark | System / Light / Dark | System | Light or Dark holds Paseo in that mode whatever the OS is set to: the glass and materials, native menus and dialogs, and every page that follows the system (Paseo's System theme, browser tabs). System keeps stock Paseo behaviour. |
| Material | macOS: `none`, `sidebar`, `hud`, `under-window`, ..., then 24 Liquid Glass variants (`glass-regular`, `glass-clear`, `glass-sidebar`, ...); Windows: `acrylic`, `mica`, `tabbed`, `none` | macOS `none`, Windows `acrylic` | On macOS an Apple vibrancy material, where `none` uses the blur radius instead, or a Liquid Glass variant (macOS 26 or later; older macOS uses the blur radius instead). On Windows a Windows 11 backdrop; `none` turns it off and gives a solid window in Paseo's theme colour. |
| Blur radius | 0 - 60 | 30 | macOS only: background blur behind the window, used when Material is `none`. A Liquid Glass variant on macOS older than 26 falls back to the radius last set here. Windows' materials have a fixed blur. |
| Tint | 0 - 100% | 85% | How much of the theme colour washes over the blur. Off with `none` on Windows, where nothing shows through. |
| Main pane glass | on / off | on | Extends the glass behind chats and editors; off keeps the main pane solid. |
| Blur inside the window | on / off | on | Blurs what is behind the message box, its chips, your messages and expanded tool calls. Off leaves them a little more see-through, makes the scroll-to-bottom button solid, fades the chat out above the chips so no text runs behind them, and uses less graphics memory (about a quarter less in our test) and less CPU while a chat scrolls. The window's own glass, menus and dialogs do not change. |
| Panel bars | Fade, Glass card, None | Fade | What sits behind the main panel's title and tabs, and the Explorer's tabs and toolbars. Fade is a darker shade that dissolves into the panel. Glass card puts the rows on one rounded frosted card, and does the same for the bottom of the sidebar, the Explorer's Commits section and each file header in a diff. It also rounds the Explorer's rows and a diff's changed lines, and ends the bottom cards on one line. |
| Sidebar edges | Line, Soft shade, Faded ends, None | Line | What marks the edge between each sidebar and the main panel, with any Panel bars style. Soft shade makes the sidebars slightly darker, dissolving towards the main panel. Faded ends keeps the line and fades its top and bottom. The lines between split panes stay. |

### Better Paseo

Choose how [better-paseo](https://github.com/RoundRedDot/better-paseo)'s parts look. Most rows change as soon as you pick them. A **Flat** look, and the **Restyle Better Paseo** switch when it was off as the plugin loaded, apply when the plugin next loads: press **Reload** at the bottom of the section. A line under each row says whether the change reached that version of better-paseo. The first build after updating this plugin is needed to carry it, and a better-paseo update that changes the code a row looks for shows that row as not applied; the rest still work.

| Control | Choices | Default | Effect |
| --- | --- | --- | --- |
| Restyle Better Paseo | on / off | on | Off leaves every row below as better-paseo draws it, except that its menus, hover cards, selection bar, details panel, tasks board tips and floating buttons stay opaque, as with Solid: this build clears the colour better-paseo fills them from, so drawn as it draws them they would be see-through. |
| Tool calls | Card, Glass, Flat | Flat | Card is better-paseo's filled card. Glass keeps the card with a frosted fill. Flat draws the call as a plain row, with no card. |
| Thoughts | Card, Glass, Flat | Flat | The same three looks for the agent's reasoning. |
| Agent notices | Solid, Glass | Glass | The message inside an opened notice. |
| Tool output | Solid, Glass | Glass | The code, file previews and command output inside an opened tool call. |
| Code blocks | Solid, Glass | Glass | Code blocks in replies, HTML and SVG ones included. |
| Codex cards | Solid, Glass | Glass | Codex's file groups, plan cards and result blocks, and the insight and Feishu decision cards. |
| Work summary | Solid, Glass | Glass | The Work card and its files list at the end of a turn. |
| Your message | Solid, Glass | Glass | The bubble around what you typed. |
| Tasks card | Solid, Glass, Borderless | Glass | The tasks overview at the top of the sidebar. Glass gives it the frosted fill. Borderless drops its fill, border and shadow so the counts sit on the sidebar. In both, its buttons get see-through fills. |
| Menus and tooltips | Solid, Glass | Glass | better-paseo's menus, the name tooltips on its buttons, the step counts shown when you hover a Work card, and its pickers. Solid gives them the window's opaque base colour with no blur. |
| Hover cards | Solid, Glass | Glass | The preview that opens over a link, a file or a tool call. |
| Selection bar | Solid, Glass | Glass | The bar that appears when you select text, and the copy button for a selected block. |
| Details panel | Solid, Glass | Glass | The panel that shows a turn's details, docked, floating or as a drawer. |
| Tasks board tips | Solid, Glass | Glass | The tips and notes on the tasks board, and a file you open from a task's messages in its side panel. |
| Buttons over content | Solid, Glass | Glass | The small buttons that float over the chat, such as the jump to the latest message and the image expand button. |

The fade under the buttons at the end of a row always stays opaque so it hides the text behind it, and better-paseo's switches always keep a solid knob when off.

### Generative UI

Choose how [Generative UI](https://github.com/anh-chu/paseo-plugin-genui)'s cards and controls look. These rows work like Better Paseo's: a line under each says whether it reached the loaded version, and **Reload** applies the switch after it was off.

| Control | Choices | Default | Effect |
| --- | --- | --- | --- |
| Restyle Generative UI | on / off | on | Off leaves every row below as the plugin draws it. |
| Outer card | Solid, Glass, Borderless | Glass | The card around a whole block. Borderless drops its fill and its border, so the content sits on the chat. |
| Inner cards and panels | Solid, Glass | Glass | Cards inside a card, and the panels most components draw: charts, plans, boards, calendars, diagrams and the rest. |
| Code and logs | Solid, Glass | Glass | Code, diffs, logs, stack traces and JSON. |
| Tables | Solid, Glass | Glass | Tables and editable tables. |
| Inputs and buttons | Solid, Glass | Glass | Text boxes, sliders, toggles, choices, buttons and forms. |
| Badges and chips | Solid, Glass | Glass | Badges and file chips. |
| App blocks | Solid, Glass | Glass | The frame around a mini-app and the colours it gets for its own cards. |
| Queue pill | Solid, Glass | Glass | The buttons in the queued-reply pop-over above the composer. |
| Callouts | Tinted, Glass | Tinted | Tinted is the plugin's own fill. Glass uses the frosted fill instead. |

### Terminal

Terminal changes are baked into the copy, so they apply on the next rebuild or update. After you change one, the first row of the Terminal card, **Apply terminal changes**, says "Your changes show after a rebuild" and its **Rebuild & restart** button turns on. Font size and left padding are number boxes: a value in range applies as you type, and leaving the box shows the value that was saved.

| Control | Range | Default | Effect |
| --- | --- | --- | --- |
| Follow Ghostty config | on / off | on | Lets your Ghostty config override the rows below. See below. |
| Font size | 8 - 32, step 0.5 | 13.5 | Terminal font size. Turn on **Use Paseo's Code size** to follow Settings > Appearance > Code instead. |
| Line height | 1.0 - 2.0, step 0.05 | 1.1 | Row height as a multiple of the font size. |
| Font weight | 100 - 900, step 100 | 400 | Weight of normal text. |
| Bold weight | 100 - 900, step 100 | 600 | Weight of bold text. |
| Cursor | `bar`, `block`, `underline` | `bar` | Cursor shape. |
| Left padding | 0 - 40 px | 10 | Space between the pane edge and the terminal text. |
| Terminal colours | Oxocarbon / Paseo default | Oxocarbon | The [Oxocarbon](https://github.com/nyoom-engineering/oxocarbon.nvim) ANSI palette, or Paseo's own. |

With **Follow Ghostty config** on, a key set in `~/.config/ghostty/config` wins over the matching row: `font-family`, `font-style` (font weight), `font-style-bold` (bold weight), `cursor-style` (cursor) and `adjust-cell-height` as a percentage (line height). The font family has no row; without Ghostty it stays on Paseo's Code font. Rows Ghostty is setting show "Set by Ghostty config". With it off, the Ghostty config is not read.

Oxocarbon terminal colours pair with [paseo-oxocarbon](https://github.com/MomePP/paseo-oxocarbon), which matches the rest of the app.

### General

Applied live on that host's device, without a restart. The first build after updating the plugin is needed to carry the patches these toggles rely on.

| Control | Range | Default | Effect |
| --- | --- | --- | --- |
| Open files in a new tab | on / off | off | Clicking a file in Files, or opening one from Changes, always opens a new tab instead of replacing the focused unmodified file tab. Off keeps stock Paseo behaviour. |
| WebHID device chooser | on / off | on | When a page in a browser tab asks for a HID device, a dialog lists the devices it asked for and grants only the one you pick, until Paseo quits. Off keeps stock Paseo behaviour: the request finds no device. |

### Build

The **Build** tab shows which Paseo is running and whether it is the Vibrancy build, what is waiting, and the report from the last build:

- **Paseo version** is the running version, with "Vibrancy build" or "Stock Paseo" under it.
- **Updates** says whether a newer release is available, whether your changes need a rebuild, or that you are up to date. **Check** looks on GitHub for a newer Paseo release. The second button does the build: **Update to v<version>** downloads the newer release and rebuilds onto it, **Rebuild & restart** rebuilds the release you are running, and **Build & restart** makes the first Vibrancy copy from stock Paseo. It is the highlighted button when there is something to apply.
- **Last build report** is folded away behind a summary such as "58 patches applied". It opens by itself when a patch missed.

Each build button asks first: Paseo restarts when the build finishes, which interrupts running agents and closes terminal sessions. While a build runs, a progress bar shows the current step.

Paseo's own **Update available** card appears in the sidebar when a newer Paseo release exists, or when the plugin has changed since your copy was built. Its button does the same as the build button on the Build tab, and so does **App updates** in Paseo's About settings. The plugin checks at launch and then every hour, so a release published while Paseo stays open still shows up. **Automatic updates: Off** in About hides the card. A page that isn't this computer's Vibrancy copy, such as a browser or stock Paseo, gets a sidebar row that opens the Build tab instead.

## How it works

- The plugin's server half downloads the matching Paseo release and verifies it. On macOS that is twice: by checksum, and by Paseo's Developer ID signature. Paseo's Windows builds are unsigned, so on Windows the only check is the SHA-256 checksum GitHub records for the release file.
- It then patches a copy and adds a small main-process hook. On macOS it also adds a native blur module and signs the copy ad-hoc; on Windows the hook sets a Windows 11 backdrop material, and the build first checks that Paseo still loads a modified `app.asar`.
- macOS refuses to launch a modified bundle that still carries Paseo's original signature, and on Windows the installed Paseo would undo the patches the next time it updates itself, so the copy lives separately and updates through the plugin. Paseo's own updater is switched off inside the copy, and its update card builds the copy instead. Updating a copy also deletes any stock Paseo that updater had downloaded.
- Every patch is matched by content. If a Paseo release moves one, the build report lists it as `MISSED` and the rest still apply.

## Files

| macOS | Windows | Purpose |
| --- | --- | --- |
| `~/Applications/Paseo-Vibrancy.app` | `%LOCALAPPDATA%\Programs\Paseo-Vibrancy` | The patched copy |
| `~/Library/Application Support/Paseo/paseo-vibrancy.json` | `%APPDATA%\Paseo\paseo-vibrancy.json` | Live appearance settings |
| `~/Library/Caches/paseo-vibrancy/` | `%LOCALAPPDATA%\paseo-vibrancy\cache` | Verified Paseo downloads |
| `~/Library/Logs/paseo-vibrancy-swap.log` | `%LOCALAPPDATA%\paseo-vibrancy\swap.log` | What happened during the last restart |

## Troubleshooting

### macOS keeps asking for Screen Recording

Copies built by plugin 0.5.2 or earlier looked like a new app to macOS after every rebuild, and stock Paseo shares the copy's entry in **Screen & System Audio Recording**, so turning it on in System Settings did not take. Copies built by later versions keep the same identity across rebuilds. After your first rebuild on such a version, grant the permission once more:

1. Quit Paseo-Vibrancy.
2. In **System Settings > Privacy & Security > Screen & System Audio Recording**, select **Paseo** and remove it with `−`. Or, from a terminal: `tccutil reset ScreenCapture sh.paseo.desktop`.
3. Open Paseo-Vibrancy, repeat what asked for the permission, and allow it.

The grant then lasts through later rebuilds, and it covers stock Paseo too.

## Uninstall

```sh
paseo plugin remove paseo-vibrancy
rm -rf ~/Applications/Paseo-Vibrancy.app ~/Library/Caches/paseo-vibrancy ~/Library/Application\ Support/Paseo/paseo-vibrancy.json ~/Library/Logs/paseo-vibrancy-swap.log
```

On Windows, in PowerShell:

```powershell
paseo plugin remove paseo-vibrancy
Remove-Item -Recurse -Force "$env:LOCALAPPDATA\Programs\Paseo-Vibrancy", "$env:LOCALAPPDATA\paseo-vibrancy", "$env:APPDATA\Paseo\paseo-vibrancy.json", "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Paseo Vibrancy.lnk"
```

Then launch the regular Paseo again.

## Development

```sh
npm install
npm test
npm run typecheck
```

After editing, run `paseo plugin reload paseo-vibrancy`. Changes to the patches only take effect after a rebuild. Notes on internals and gotchas are in [`.claude/knowledges/paseo-vibrancy.md`](.claude/knowledges/paseo-vibrancy.md).

## License

[MIT](LICENSE)
