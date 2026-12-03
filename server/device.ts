import { createHash } from "node:crypto";
import { hostname } from "node:os";

export function deviceToken(settingsDir: string, host: string = hostname()): string {
  return createHash("sha1").update(`${host}|${settingsDir}`).digest("hex").slice(0, 12);
}
