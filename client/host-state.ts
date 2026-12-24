import type { VibrancyStatus } from "../shared/rpc.ts";
import type { VibrancySettings } from "../shared/vibrancy.ts";

/**
 * Each settings tab is its own mount, so what the last one knew lives here,
 * per host: a new mount starts from it instead of from defaults, and reads
 * settings from the server only once the save the last mount started has landed.
 */
type HostState = {
  settings: VibrancySettings | null;
  status: VibrancyStatus | null;
  /** The end of the chain of saves sent so far; never rejects. */
  saves: Promise<void>;
  /** Counts edits, so a read that began before one does not overwrite it. */
  edits: number;
};

const hosts = new Map<string, HostState>();

function state(hostId: string): HostState {
  let host = hosts.get(hostId);
  if (host === undefined) {
    host = { settings: null, status: null, saves: Promise.resolve(), edits: 0 };
    hosts.set(hostId, host);
  }
  return host;
}

export const lastSettings = (hostId: string): VibrancySettings | null => state(hostId).settings;
export const lastStatus = (hostId: string): VibrancyStatus | null => state(hostId).status;

export function rememberStatus(hostId: string, status: VibrancyStatus): void {
  state(hostId).status = status;
}

/** Records an edit the moment it is made, ahead of its debounced save. */
export function rememberEdit(hostId: string, settings: VibrancySettings): void {
  const host = state(hostId);
  host.settings = settings;
  host.edits += 1;
}

/** Sends after every earlier save, so an older value never lands last. Rejects with this save's own error. */
export function saveSettings(
  hostId: string,
  settings: VibrancySettings,
  send: (settings: VibrancySettings) => Promise<unknown>,
): Promise<void> {
  const host = state(hostId);
  const done = host.saves.then(() => send(settings)).then(() => undefined);
  host.saves = done.catch(() => undefined);
  return done;
}

/** Waits for any save in flight, then reads. An edit made while waiting or reading wins over what was read. */
export async function loadSettings(hostId: string, read: () => Promise<VibrancySettings>): Promise<VibrancySettings> {
  const host = state(hostId);
  const editsBefore = host.edits;
  await host.saves;
  const loaded = await read();
  if (host.edits === editsBefore) {
    host.settings = loaded;
  }
  return host.settings ?? loaded;
}

/** The last measured page width, so the two-column layout does not open as one column on each tab switch. */
let lastWidth = 0;
export const rememberedWidth = (): number => lastWidth;
export function rememberWidth(width: number): void {
  lastWidth = width;
}
