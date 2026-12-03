import { createHash } from "node:crypto";
import { hostname } from "node:os";

/**
 * Names the device a settings directory belongs to. `pv.js` puts it on `<html>` (`data-pv-device`)
 * and `vibrancy.status` reports it for its host, so the Vibrancy screen can tell whether the page
 * it runs in is the host it edits: only then does what that page loaded say anything about the settings.
 * `pv.js` computes the same value in plain JS; `test/main-hook.test.ts` checks that they agree.
 */
export function deviceToken(settingsDir: string, host: string = hostname()): string {
  return createHash("sha1").update(`${host}|${settingsDir}`).digest("hex").slice(0, 12);
}
