import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Beside the settings file: pv.js creates it once with a random id, the daemon reads it. */
export const DEVICE_FILE = "paseo-vibrancy-device";

/** "" when pv.js never created the file, as with a Paseo that is not a Vibrancy build. */
export function readDeviceToken(settingsDir: string): string {
  try {
    return readFileSync(join(settingsDir, DEVICE_FILE), "utf8").trim();
  } catch {
    return "";
  }
}
