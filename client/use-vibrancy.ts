/**
 * The state every settings tab shares: this host's `VibrancySettings`, saved
 * through `setSettingsRpc` debounced 150ms so dragging a slider doesn't flood
 * the server (that host's `pv.js` sees its settings file change and applies it
 * to that device's windows), plus the build status, kept fresh by polling
 * while a build runs. Each tab is a separate mount, so `host-state.ts` carries
 * what one mount knew to the next.
 */

import { useEffect, useRef, useState } from "react";

import { useRpc } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";

import { PluginLooksSchema } from "../shared/plugin-looks.ts";
import { buildRpc, checkUpdateRpc, getSettingsRpc, setSettingsRpc, statusRpc } from "../shared/rpc.ts";
import type { VibrancyStatus } from "../shared/rpc.ts";
import { TERMINAL_DEFAULTS, VIBRANCY_DEFAULTS } from "../shared/vibrancy.ts";
import type { GhosttyTerminal, VibrancySettings } from "../shared/vibrancy.ts";
import { lastSettings, lastStatus, loadSettings, rememberEdit, rememberStatus, saveSettings } from "./host-state.ts";

const SET_SETTINGS_DEBOUNCE_MS = 150;
const BUILD_POLL_MS = 500;

const defaultSettings = (): VibrancySettings => ({
  ...VIBRANCY_DEFAULTS,
  terminal: { ...TERMINAL_DEFAULTS },
  plugins: PluginLooksSchema.parse(undefined),
});

type BuildInput = { version?: string; restart: boolean };

export function useVibrancy(hostId: string) {
  const toast = useToast();
  const getSettings = useRpc(getSettingsRpc);
  const setSettingsRemote = useRpc(setSettingsRpc);
  const fetchStatus = useRpc(statusRpc);
  const checkUpdate = useRpc(checkUpdateRpc);
  const build = useRpc(buildRpc);

  const remembered = lastSettings(hostId);
  const [settings, setSettingsState] = useState<VibrancySettings>(remembered ?? defaultSettings());
  const [settingsLoaded, setSettingsLoaded] = useState(remembered !== null);
  const [status, setStatusState] = useState<VibrancyStatus | null>(lastStatus(hostId));
  const [busy, setBusy] = useState(false);
  /** Set once `vibrancy.build` queues a job, so polling starts before `status.building` has been fetched. */
  const [buildQueued, setBuildQueued] = useState(false);
  const settingsRef = useRef(settings);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The toast for the build this screen started; null when the screen joined a build already running. */
  const buildSuccessRef = useRef<string | null>(null);
  const unmountedRef = useRef(false);
  /** The most recently edited settings not yet sent; flushed on unmount. */
  const pendingRef = useRef<VibrancySettings | null>(null);

  const setStatus = (next: VibrancyStatus) => {
    rememberStatus(hostId, next);
    setStatusState(next);
  };

  const refreshStatus = () => {
    fetchStatus({})
      .then(setStatus)
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Failed to load Vibrancy status");
      });
  };

  useEffect(() => {
    unmountedRef.current = false;
    loadSettings(hostId, () => getSettings({}))
      .then((loaded) => {
        if (unmountedRef.current) {
          return;
        }
        settingsRef.current = loaded;
        setSettingsState(loaded);
        setSettingsLoaded(true);
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Failed to load Vibrancy settings");
      })
      // After the read, which waits for the last tab's save: the status compares the build with what is saved.
      .finally(refreshStatus);
    return () => {
      unmountedRef.current = true;
      clearTimeout(debounceRef.current);
      const pending = pendingRef.current;
      pendingRef.current = null;
      if (pending) {
        saveSettings(hostId, pending, setSettingsRemote).catch((error: unknown) => {
          toast.error(error instanceof Error ? error.message : "Failed to save vibrancy settings");
        });
      }
    };
  }, []);

  /** Applies `edit` to the latest settings, not the ones this render closed over. */
  function update(edit: (current: VibrancySettings) => VibrancySettings) {
    const next = edit(settingsRef.current);
    settingsRef.current = next;
    rememberEdit(hostId, next);
    setSettingsState(next);
    pendingRef.current = next;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const toSave = pendingRef.current;
      pendingRef.current = null;
      if (toSave) {
        saveSettings(hostId, toSave, setSettingsRemote)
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
  }, [polling]);

  async function runBuild(input: BuildInput, successMessage: string) {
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

  async function checkForUpdates() {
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

  const runningVibrancyBuild = status?.runningVibrancyBuild ?? false;
  const needsRebuild = Boolean(status?.runningVibrancyBuild && !status.fingerprintMatches);
  /** Appearance controls need a Vibrancy build to act on, and nothing rebuilding it. */
  const appearanceDisabled = !settingsLoaded || !runningVibrancyBuild || busy || polling;
  const ghostty: GhosttyTerminal = settings.terminal.followGhostty ? (status?.ghostty ?? {}) : {};

  return {
    settings,
    settingsLoaded,
    status,
    busy,
    polling,
    runningVibrancyBuild,
    needsRebuild,
    appearanceDisabled,
    ghostty,
    update,
    updateTerminal: (patch: Partial<VibrancySettings["terminal"]>) =>
      update((current) => ({ ...current, terminal: { ...current.terminal, ...patch } })),
    runBuild,
    checkForUpdates,
  };
}

export type Vibrancy = ReturnType<typeof useVibrancy>;
