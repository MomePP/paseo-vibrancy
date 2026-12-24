/**
 * The page global through which Paseo's own update card and its Updates
 * settings reach this plugin. The patched renderer defines it
 * (`NATIVE_UPDATES` in `server/renderer-patches.ts`); the plugin's client
 * connects a port to it (`client/native-update.ts`).
 */
export const UPDATE_BRIDGE_GLOBAL = "__paseoVibrancyUpdates";

/** What Paseo's `checkDesktopAppUpdate` resolves to. */
export type UpdateCheckResult = {
  hasUpdate: boolean;
  /** The card reads "ready to install" with "Install & restart", or else "available to download" with "Download". */
  readyToInstall: boolean;
  downloading: boolean;
  currentVersion: string | null;
  latestVersion: string | null;
  body: string | null;
  date: string | null;
  errorMessage: string | null;
};

/** What Paseo's `installDesktopAppUpdate` resolves to. */
export type UpdateInstallResult = { installed: boolean; version: string | null; message: string; errorMessage?: string };

/** What Paseo's `setDownloadProgress` takes; `null` shows "Installing" instead of a progress bar. */
export type UpdateDownloadProgress = {
  version: string | null;
  percent: number;
  transferred: number;
  total: number;
  bytesPerSecond: number;
} | null;

export type UpdatePort = {
  check(options: { intent: "manual" | "automatic" }): Promise<UpdateCheckResult>;
  install(onProgress: (progress: UpdateDownloadProgress) => void): Promise<UpdateInstallResult>;
};

export type UpdateBridge = {
  /** Returns the disconnect, which does nothing once another port has taken over. */
  connect(port: UpdatePort): () => void;
};
