import { expect, test } from 'bun:test';
import { createToolbarIconSync } from '../src/toolbar-icon';

test('toolbar follows each confirmed theme and resets for missing or invalid themes', async () => {
  const calls: unknown[] = [];
  const sync = createToolbarIconSync(async details => { calls.push(details); });
  for (const theme of ['ossie-pop', 'confetti', 'midnight-signal', 'citrus-field', 'atelier', 'quiet-current']) {
    await sync(theme);
    expect(calls.at(-1)).toEqual({ path: { 16: `icons/${theme}/ossie-16.png`, 32: `icons/${theme}/ossie-32.png` } });
  }
  await sync(undefined);
  expect(calls.at(-1)).toEqual({ path: { 16: 'icons/ossie-16.png', 32: 'icons/ossie-32.png' } });
  const count = calls.length;
  await sync('../../unexpected');
  expect(calls.length).toBe(count);
});

test('failed icon updates can retry without rejecting connection or capture work', async () => {
  let attempts = 0;
  const sync = createToolbarIconSync(async () => {
    if (++attempts === 1) throw Error('Browser icon API unavailable');
  });
  await expect(sync('confetti')).resolves.toBeUndefined();
  await sync('confetti');
  expect(attempts).toBe(2);
  await sync('confetti');
  expect(attempts).toBe(2);
});

test('slow older updates cannot overwrite the most recent selected theme', async () => {
  const completed: string[] = [];
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  const sync = createToolbarIconSync(async details => {
    if (details.path[16].includes('/confetti/')) await first;
    completed.push(details.path[16]);
  });
  const older = sync('confetti');
  const latest = sync('citrus-field');
  release();
  await Promise.all([older, latest]);
  expect(completed).toEqual(['icons/confetti/ossie-16.png', 'icons/citrus-field/ossie-16.png']);
});
