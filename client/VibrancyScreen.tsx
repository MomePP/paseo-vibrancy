/**
 * The Vibrancy settings screen. Appearance edits `VibrancySettings` of the
 * host picked in the header, saved through `setSettingsRpc` debounced 150ms so
 * dragging a slider doesn't flood the server; that host's `pv.js` sees its
 * settings file change and applies it to that device's windows. Build reports
 * the running/built-from/latest versions, drives rebuild/update (both restart
 * Paseo), and shows a progress bar while a build runs.
 *
 * Also mounted (via `index.client.tsx`'s conditional `addScreen`) as the
 * launch-time "update available" / "rebuild needed" sidebar surface — same
 * component, opened on the Build tab.
 */

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Text, View } from "react-native";

import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { useRpc } from "@getpaseo/plugin/client";
import {
  ScrollView,
  SettingsAction,
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";

import { BUILD_STEPS } from "../shared/build-progress.ts";
import { PLUGIN_IDS, PLUGIN_LOOKS, PluginLooksSchema, withPluginLook } from "../shared/plugin-looks.ts";
import type { PluginId } from "../shared/plugin-looks.ts";
import { LIQUID_GLASS, VIBRANCY_DEFAULTS, TERMINAL_DEFAULTS, materialsFor } from "../shared/vibrancy.ts";
import type { AppAppearance, Material } from "../shared/vibrancy.ts";
import type { VibrancySettings } from "../shared/vibrancy.ts";
import { buildRpc, checkUpdateRpc, getSettingsRpc, setSettingsRpc, statusRpc } from "../shared/rpc.ts";
import type { VibrancyStatus } from "../shared/rpc.ts";
import { compareVersions } from "../shared/version.ts";
import PluginLooksSection from "./PluginLooksSection.tsx";
import { readPageLooks } from "./plugin-looks-status.ts";
import Preview from "./Preview.tsx";
import type { PreviewKind } from "./Preview.tsx";
import RangeRow from "./RangeRow.tsx";
import Segmented from "./Segmented.tsx";
import type { SegmentedOption } from "./Segmented.tsx";
import { useWideHostColumn } from "./wide-host-column.ts";

const SET_SETTINGS_DEBOUNCE_MS = 150;
const BUILD_POLL_MS = 500;

const TWO_COLUMN_MIN = 960;
/** The host's own margin below each section, so the columns sit as far apart as the cards stack. */
const COLUMN_GAP = 24;

/** `0-60` for the blur slider's native-platform fallback (discrete steps). */
const BLUR_STEPS = [0, 10, 20, 30, 40, 50, 60];
/** `0-100%` for the tint slider's native-platform fallback. */
const TINT_STEPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

const APPEARANCE_OPTIONS: { label: string; value: AppAppearance }[] = [
  { label: "System", value: "system" },
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
];

const GLASS_LABELS = new Map<Material, string>(LIQUID_GLASS);

const materialOption = (material: Material) => {
  const glass = GLASS_LABELS.get(material);
  return {
    label: glass
      ? `Liquid Glass · ${glass}`
      : material
          .split("-")
          .map((word) => word[0]!.toUpperCase() + word.slice(1))
          .join(" "),
    value: material,
  };
};

const range = (min: number, max: number, step: number) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1000) / 1000);

/** Native-platform fallbacks for the terminal range rows (discrete steps). */
const FONT_SIZE_STEPS = range(8, 32, 0.5);
const LINE_HEIGHT_STEPS = range(1, 2, 0.05);
const PADDING_STEPS = range(0, 40, 1);

const WEIGHT_OPTIONS = range(100, 900, 100).map((n) => ({ label: String(n), value: String(n) }));
const CURSOR_OPTIONS = [
  { label: "Bar", value: "bar" as const },
  { label: "Block", value: "block" as const },
  { label: "Underline", value: "underline" as const },
];
const ANSI_OPTIONS = [
  { label: "Oxocarbon", value: "oxocarbon" as const },
  { label: "Paseo default", value: "paseo" as const },
];

type PageTab = "window" | PluginId | "terminal" | "general" | "build";

/** Module state, so the page reopens on the tab it was left on. */
let openTab: PageTab = "window";

export default function VibrancyScreen({ theme, layout, initialTab }: PluginSurfaceProps & { initialTab?: PageTab }) {
  const toast = useToast();
  const getSettings = useRpc(getSettingsRpc);
  const setSettingsRemote = useRpc(setSettingsRpc);
  const fetchStatus = useRpc(statusRpc);
  const checkUpdate = useRpc(checkUpdateRpc);
  const build = useRpc(buildRpc);

  const [settings, setSettings] = useState<VibrancySettings>({
    ...VIBRANCY_DEFAULTS,
    terminal: { ...TERMINAL_DEFAULTS },
    plugins: PluginLooksSchema.parse(undefined),
  });
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [status, setStatus] = useState<VibrancyStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTabState] = useState<PageTab>(initialTab ?? openTab);
  const [floatingPart, setFloatingPart] = useState("menus");
  /** Set once `vibrancy.build` queues a job, so polling starts before `status.building` has been fetched. */
  const [buildQueued, setBuildQueued] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The toast for the build this screen started; null when the screen joined a build already running. */
  const buildSuccessRef = useRef<string | null>(null);
  const unmountedRef = useRef(false);
  /** The most recently edited settings not yet confirmed saved; flushed on unmount. */
  const pendingRef = useRef<VibrancySettings | null>(null);

  const refreshStatus = () => {
    fetchStatus({})
      .then(setStatus)
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Failed to load Vibrancy status");
      });
  };

  useEffect(() => {
    getSettings({})
      .then((loaded) => {
        setSettings(loaded);
        setSettingsLoaded(true);
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Failed to load Vibrancy settings");
      });
    refreshStatus();
    return () => {
      unmountedRef.current = true;
      clearTimeout(debounceRef.current);
      const pending = pendingRef.current;
      pendingRef.current = null;
      if (pending) {
        setSettingsRemote(pending).catch((error: unknown) => {
          console.error("[vibrancy] failed to flush vibrancy settings on unmount", error);
        });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateSettings(next: VibrancySettings) {
    setSettings(next);
    pendingRef.current = next;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const toSave = pendingRef.current;
      pendingRef.current = null;
      if (toSave) {
        setSettingsRemote(toSave)
          .then(() => {
            if (!unmountedRef.current) {
              refreshStatus();
            }
          })
          .catch((error: unknown) => {
            toast.error(error instanceof Error ? error.message : "Failed to save vibrancy settings");
          });
      }
    }, SET_SETTINGS_DEBOUNCE_MS);
  }

  /**
   * `vibrancy.build` returns as soon as the build is queued or busy (the
   * daemon's plugin RPCs time out at 30s, well short of an Update), so its
   * response isn't the outcome. While a build runs, whether this screen
   * started it or was reopened mid-build, poll `vibrancy.status` until
   * `building` flips back to false, then surface the error it settled with
   * or a success toast.
   */
  const polling = buildQueued || Boolean(status?.building);
  useEffect(() => {
    if (!polling) {
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      let latestStatus: VibrancyStatus;
      try {
        latestStatus = await fetchStatus({});
      } catch (error) {
        if (!cancelled) {
          setBuildQueued(false);
          toast.error(error instanceof Error ? error.message : "Failed to load Vibrancy status");
        }
        return;
      }
      if (cancelled) {
        return;
      }
      setStatus(latestStatus);
      if (latestStatus.building) {
        timer = setTimeout(tick, BUILD_POLL_MS);
        return;
      }
      setBuildQueued(false);
      const successMessage = buildSuccessRef.current ?? "Build finished";
      buildSuccessRef.current = null;
      if (latestStatus.lastError) {
        toast.error(latestStatus.lastError);
      } else {
        toast.show(successMessage);
      }
    };
    timer = setTimeout(tick, BUILD_POLL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [polling]);

  async function runBuild(input: { version?: string; restart: boolean }, successMessage: string) {
    setBusy(true);
    try {
      const queued = await build(input);
      if (!queued.ok) {
        toast.error(queued.error ?? "Build already running");
        return;
      }
      buildSuccessRef.current = successMessage;
      if (!unmountedRef.current) {
        setBuildQueued(true);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Build failed");
    } finally {
      if (!unmountedRef.current) {
        setBusy(false);
      }
    }
  }

  async function onCheckUpdate() {
    setBusy(true);
    try {
      const result = await checkUpdate({});
      if (result.error) {
        toast.error(result.error);
      } else if (result.release) {
        toast.show(`Paseo ${result.release.version} is the latest release`);
      } else {
        toast.show("No release found");
      }
      refreshStatus();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Check failed");
    } finally {
      setBusy(false);
    }
  }

  const isWeb = layout.platform === "web";
  const rootRef = useRef<View>(null);
  useWideHostColumn(rootRef, isWeb && !layout.compact);
  const [width, setWidth] = useState(0);
  const twoColumns = isWeb && !layout.compact && width >= TWO_COLUMN_MIN;
  const runningVibrancyBuild = status?.runningVibrancyBuild ?? false;
  const appearanceDisabled = !settingsLoaded || !runningVibrancyBuild || busy || polling;
  const blurDisabled = appearanceDisabled || settings.material !== "none";
  const tintDisabled = appearanceDisabled || (status?.platform === "win32" && settings.material === "none");
  const latest = status?.latest ?? null;
  const updateAvailable =
    latest !== null && status?.runningVersion != null && compareVersions(latest.version, status.runningVersion) > 0;
  const updateAppearance = (patch: Partial<VibrancySettings>) => updateSettings({ ...settings, ...patch });

  const appearanceSection = (
    <SettingsSection key="appearance" title="Appearance">
      <SettingsCard>
        <SettingsSelect
          label="Material"
          value={settings.material}
          options={(status ? materialsFor(status.platform) : [settings.material]).map(materialOption)}
          onValueChange={(material) => updateAppearance({ material })}
          disabled={appearanceDisabled}
        />
        {/* The host's OS, not this device's: Windows' background materials have a fixed blur, no radius to set. */}
        {(status?.platform ?? "darwin") === "darwin" && (isWeb ? (
          <RangeRow
            label="Blur radius"
            value={settings.blurRadius}
            min={0}
            max={60}
            step={1}
            disabled={blurDisabled}
            theme={theme}
            onChange={(blurRadius) => updateAppearance({ blurRadius })}
          />
        ) : (
          <SettingsSelect
            label="Blur radius"
            value={String(settings.blurRadius)}
            options={BLUR_STEPS.map((n) => ({ label: String(n), value: String(n) }))}
            onValueChange={(v) => updateAppearance({ blurRadius: Number(v) })}
            disabled={blurDisabled}
          />
        ))}
        {isWeb ? (
          <RangeRow
            label="Tint"
            value={Math.round(settings.tint * 100)}
            min={0}
            max={100}
            step={1}
            disabled={tintDisabled}
            theme={theme}
            format={(pct) => `${pct}%`}
            onChange={(pct) => updateAppearance({ tint: pct / 100 })}
          />
        ) : (
          <SettingsSelect
            label="Tint"
            value={String(Math.round(settings.tint * 100))}
            options={TINT_STEPS.map((n) => ({ label: `${n}%`, value: String(n) }))}
            onValueChange={(v) => updateAppearance({ tint: Number(v) / 100 })}
            disabled={tintDisabled}
          />
        )}
        <SettingsSwitch
          label="Main pane glass"
          value={settings.paneGlass}
          onValueChange={(paneGlass) => updateAppearance({ paneGlass })}
          disabled={appearanceDisabled}
        />
      </SettingsCard>
    </SettingsSection>
  );

  const windowSection = (
    <SettingsSection key="window" title="Window">
      <SettingsCard>
        <SettingsSelect
          label="Light or dark"
          hint="Light or Dark keeps Paseo in that mode whatever the system is set to"
          value={settings.appearance}
          options={APPEARANCE_OPTIONS}
          onValueChange={(appearance) => updateSettings({ ...settings, appearance })}
          disabled={appearanceDisabled}
        />
      </SettingsCard>
    </SettingsSection>
  );

  const tabsSection = (
    <SettingsSection key="tabs" title="Tabs">
      <SettingsCard>
        <SettingsSwitch
          label="Open files in a new tab"
          hint="Files and Changes never replace the focused file tab"
          value={settings.openFilesInNewTab}
          onValueChange={(openFilesInNewTab) => updateSettings({ ...settings, openFilesInNewTab })}
          disabled={appearanceDisabled}
        />
      </SettingsCard>
    </SettingsSection>
  );

  const browserSection = (
    <SettingsSection key="browser" title="Browser">
      <SettingsCard>
        <SettingsSwitch
          label="WebHID device chooser"
          hint="Pages in browser tabs can ask for a HID device; you pick it in a dialog"
          value={settings.webHidChooser}
          onValueChange={(webHidChooser) => updateSettings({ ...settings, webHidChooser })}
          disabled={appearanceDisabled}
        />
      </SettingsCard>
    </SettingsSection>
  );

  const terminal = settings.terminal;
  const terminalDisabled = !settingsLoaded;
  const ghostty = terminal.followGhostty ? (status?.ghostty ?? {}) : {};
  const overridden = new Set(Object.keys(ghostty));
  const ghosttyHint = (key: string, hint?: string): string | undefined =>
    overridden.has(key) ? "Set by Ghostty config" : hint;
  const updateTerminal = (patch: Partial<VibrancySettings["terminal"]>) =>
    updateSettings({ ...settings, terminal: { ...terminal, ...patch } });

  const terminalSection = (
    <SettingsSection key="terminal" title="Terminal">
      <SettingsCard>
        <SettingsSwitch
          label="Follow Ghostty config"
          hint={
            overridden.has("fontFamily")
              ? "Ghostty's values win over the rows below; font family is also set by Ghostty config"
              : "Ghostty's values win over the rows below"
          }
          value={terminal.followGhostty}
          onValueChange={(followGhostty) => updateTerminal({ followGhostty })}
          disabled={terminalDisabled}
        />
        <SettingsSwitch
          label="Use Paseo's Code size"
          hint="Font size follows Settings > Appearance > Code"
          value={terminal.fontSize === null}
          onValueChange={(useCode) =>
            updateTerminal({ fontSize: useCode ? null : TERMINAL_DEFAULTS.fontSize })
          }
          disabled={terminalDisabled}
        />
        {isWeb ? (
          <RangeRow
            label="Font size"
            value={terminal.fontSize ?? TERMINAL_DEFAULTS.fontSize}
            min={8}
            max={32}
            step={0.5}
            disabled={terminalDisabled || terminal.fontSize === null}
            theme={theme}
            format={(size) => (terminal.fontSize === null ? "Paseo's Code size" : `${size} pt`)}
            onChange={(fontSize) => updateTerminal({ fontSize })}
          />
        ) : (
          <SettingsSelect
            label="Font size"
            value={String(terminal.fontSize ?? TERMINAL_DEFAULTS.fontSize)}
            options={FONT_SIZE_STEPS.map((n) => ({ label: `${n} pt`, value: String(n) }))}
            onValueChange={(v) => updateTerminal({ fontSize: Number(v) })}
            disabled={terminalDisabled || terminal.fontSize === null}
          />
        )}
        {isWeb ? (
          <RangeRow
            label="Line height"
            value={terminal.lineHeight}
            min={1}
            max={2}
            step={0.05}
            disabled={terminalDisabled || overridden.has("lineHeight")}
            theme={theme}
            format={(n) => ghosttyHint("lineHeight") ?? n.toFixed(2)}
            onChange={(lineHeight) => updateTerminal({ lineHeight })}
          />
        ) : (
          <SettingsSelect
            label="Line height"
            hint={ghosttyHint("lineHeight")}
            value={terminal.lineHeight.toFixed(2)}
            options={LINE_HEIGHT_STEPS.map((n) => ({ label: n.toFixed(2), value: n.toFixed(2) }))}
            onValueChange={(v) => updateTerminal({ lineHeight: Number(v) })}
            disabled={terminalDisabled || overridden.has("lineHeight")}
          />
        )}
        <SettingsSelect
          label="Font weight"
          hint={ghosttyHint("fontWeight")}
          value={String(terminal.fontWeight)}
          options={WEIGHT_OPTIONS}
          onValueChange={(v) => updateTerminal({ fontWeight: Number(v) })}
          disabled={terminalDisabled || overridden.has("fontWeight")}
        />
        <SettingsSelect
          label="Bold weight"
          hint={ghosttyHint("fontWeightBold")}
          value={String(terminal.fontWeightBold)}
          options={WEIGHT_OPTIONS}
          onValueChange={(v) => updateTerminal({ fontWeightBold: Number(v) })}
          disabled={terminalDisabled || overridden.has("fontWeightBold")}
        />
        <SettingsSelect
          label="Cursor"
          hint={ghosttyHint("cursorStyle")}
          value={terminal.cursorStyle}
          options={CURSOR_OPTIONS}
          onValueChange={(cursorStyle) => updateTerminal({ cursorStyle })}
          disabled={terminalDisabled || overridden.has("cursorStyle")}
        />
        {isWeb ? (
          <RangeRow
            label="Left padding"
            value={terminal.paddingLeft}
            min={0}
            max={40}
            step={1}
            disabled={terminalDisabled}
            theme={theme}
            format={(px) => `${px} px`}
            onChange={(paddingLeft) => updateTerminal({ paddingLeft })}
          />
        ) : (
          <SettingsSelect
            label="Left padding"
            value={String(terminal.paddingLeft)}
            options={PADDING_STEPS.map((n) => ({ label: `${n} px`, value: String(n) }))}
            onValueChange={(v) => updateTerminal({ paddingLeft: Number(v) })}
            disabled={terminalDisabled}
          />
        )}
        <SettingsSelect
          label="Terminal colours"
          value={terminal.ansi}
          options={ANSI_OPTIONS}
          onValueChange={(ansi) => updateTerminal({ ansi })}
          disabled={terminalDisabled}
        />
      </SettingsCard>
    </SettingsSection>
  );

  const needsRebuild = Boolean(status?.runningVibrancyBuild && !status.fingerprintMatches);
  const progress = status?.progress ?? null;
  const progressPercent = progress ? Math.round(progress.fraction * 100) : 0;

  const buildSection = (
    <SettingsSection key="build" title="Build">
      <SettingsCard>
        {needsRebuild && (
          <SettingsRow label="Rebuild to apply changes" hint="Terminal changes apply to the next build." />
        )}
        <SettingsRow label="Running version" hint={status?.runningVersion ?? "Unknown"} />
        <SettingsRow label="Built from" hint={status?.builtFrom ?? "Not a Vibrancy build"} />
        <SettingsRow label="Latest release" hint={latest?.version ?? "Unknown"} />
        {status && status.lastReport.length > 0 && (
          <SettingsRow label="Last build report">
            <View>
              {status.lastReport.map((line, index) => (
                <Text
                  key={index}
                  style={{
                    color: line.startsWith("MISSED") ? theme.colors.statusDanger : theme.colors.foreground,
                  }}
                >
                  {line}
                </Text>
              ))}
            </View>
          </SettingsRow>
        )}
        {progress && (
          <SettingsRow
            label={
              progress.step === "restart" ? "Restarting Paseo" : BUILD_STEPS.find((s) => s.id === progress.step)!.label
            }
            hint={progress.detail ?? undefined}
          >
            <View style={{ width: 180, flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ flex: 1, height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: theme.colors.border }}>
                <View style={{ width: `${progressPercent}%`, height: "100%", backgroundColor: theme.colors.accent }} />
              </View>
              <Text style={{ minWidth: 36, textAlign: "right", color: theme.colors.foregroundMuted }}>
                {progressPercent}%
              </Text>
            </View>
          </SettingsRow>
        )}
        <SettingsAction
          label="Check for updates"
          actionLabel="Check"
          onPress={onCheckUpdate}
          disabled={busy || polling}
        />
        {updateAvailable && latest ? (
          <SettingsAction
            label="Update & restart"
            hint={`Builds Paseo ${latest.version}, restarts Paseo and interrupts running agents`}
            actionLabel="Update & restart"
            onPress={() => runBuild({ version: latest.version, restart: true }, `Updated to ${latest.version}`)}
            disabled={busy || polling}
          />
        ) : (
          <SettingsAction
            label="Rebuild & restart"
            hint="Restarts Paseo and interrupts running agents"
            actionLabel="Rebuild & restart"
            onPress={() => runBuild({ restart: true }, "Rebuilt the Vibrancy copy")}
            disabled={busy || polling}
          />
        )}
      </SettingsCard>
    </SettingsSection>
  );

  const pageLooks = readPageLooks(status?.device ?? "");
  const pluginSection = (plugin: PluginId) => (
    <PluginLooksSection
      key={plugin}
      plugin={plugin}
      look={settings.plugins[plugin]}
      disabled={appearanceDisabled}
      report={pageLooks.report}
      page={pageLooks.page}
      rebuildNeeded={needsRebuild}
      onReload={pageLooks.reload}
      onEnabledChange={(id, enabled) => updateSettings({ ...settings, plugins: withPluginLook(settings.plugins, id, { enabled }) })}
      onModeChange={(id, part, mode) => {
        if (PLUGIN_LOOKS[id].parts.some((spec) => spec.key === part && spec.kind === "floating")) {
          setFloatingPart(part);
        }
        updateSettings({ ...settings, plugins: withPluginLook(settings.plugins, id, { part, mode }) });
      }}
    />
  );

  const tabSections: Readonly<Record<PageTab, ReactNode>> = {
    window: appearanceSection,
    "better-paseo": pluginSection("better-paseo"),
    genui: pluginSection("genui"),
    terminal: terminalSection,
    general: [windowSection, tabsSection, browserSection],
    build: buildSection,
  };
  const notBuilt = status !== null && !runningVibrancyBuild;
  const tabOptions: readonly SegmentedOption<PageTab>[] = [
    { value: "window", label: "Appearance" },
    ...PLUGIN_IDS.map((plugin) => ({ value: plugin, label: PLUGIN_LOOKS[plugin].label })),
    { value: "terminal", label: "Terminal" },
    { value: "general", label: "General" },
    { value: "build", label: "Build", badge: notBuilt || needsRebuild || updateAvailable },
  ];
  const previewKind: PreviewKind | null = tab === "general" || tab === "build" ? null : tab;
  const setTab = (next: PageTab) => {
    openTab = next;
    setTabState(next);
  };

  return (
    <View ref={rootRef} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: COLUMN_GAP }}>
        <Segmented theme={theme} value={tab} options={tabOptions} onChange={setTab} />
      </ScrollView>
      {notBuilt && tab !== "build" && (
        <View style={{ marginBottom: COLUMN_GAP }}>
          <SettingsCard>
            <SettingsRow label="Not running the Vibrancy build" hint="Build it on the Build tab to enable the live controls." />
          </SettingsCard>
        </View>
      )}
      {twoColumns && previewKind !== null ? (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: COLUMN_GAP }}>
          <View style={{ flex: 5, minWidth: 0 }}>{tabSections[tab]}</View>
          {/* A DOM element because React Native's style types have no `position: sticky`. */}
          <div style={{ flex: 4, minWidth: 0, position: "sticky", top: 16 }}>
            <Preview
              theme={theme}
              settings={settings}
              ghostty={ghostty}
              platform={status?.platform ?? "darwin"}
              runningVibrancyBuild={runningVibrancyBuild}
              kind={previewKind}
              floatingPart={floatingPart}
            />
          </div>
        </View>
      ) : (
        tabSections[tab]
      )}
    </View>
  );
}
