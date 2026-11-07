const themes = new Set(['ossie-pop', 'confetti', 'midnight-signal', 'citrus-field', 'atelier', 'quiet-current']);
type IconDetails = { path: { 16: string; 32: string } };

/** Keep cosmetic browser work outside the connection/capture queues. */
export function createToolbarIconSync(setIcon: (details: IconDetails) => Promise<void>) {
  let pending: Promise<void> = Promise.resolve();
  let applied: string | undefined;
  return (theme: unknown): Promise<void> => {
    const selected = typeof theme === 'string' && themes.has(theme) ? theme : '';
    // Serial browser calls ensure a slow old theme cannot win after a newer one.
    pending = pending.then(async () => {
      if (selected === applied) return;
      const directory = selected ? `icons/${selected}` : 'icons';
      await setIcon({ path: { 16: `${directory}/ossie-16.png`, 32: `${directory}/ossie-32.png` } });
      applied = selected;
    }).catch(() => {
      // Missing/browser-refused icons must not prevent sign-out or capture.
      // Do not remember a failed selection; the next refresh can retry it.
    });
    return pending;
  };
}
