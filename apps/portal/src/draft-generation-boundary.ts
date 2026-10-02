type GenerationView = {
  stale: boolean;
  connected: boolean;
  synced: boolean;
  presence: { id: string; name: string; field: string | null }[];
  error: string;
};

/** A known authorized newer generation locks the old editor even if re-reading fails. */
export function invalidateDraftGeneration<T extends GenerationView>(
  room: { stale: boolean; provider: { disconnect: () => void } },
  update: (change: (previous: T) => T) => void,
) {
  room.stale = true;
  update(previous => ({
    ...previous, stale: true, connected: false, synced: false, presence: [],
    error: "The Draft generation changed. Reopen the current Draft before editing.",
  }));
  room.provider.disconnect();
}
