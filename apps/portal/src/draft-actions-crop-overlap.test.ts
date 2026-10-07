import { expect, test } from 'bun:test';
import { createDraftDemoScreenReplacementActions } from './draft-demo-screen-replacement-actions';

type Room = NonNullable<ReturnType<Parameters<typeof createDraftDemoScreenReplacementActions>[0]>>;

test('an unresolved Crop blocks an older screenshot action before native history or review begins', async () => {
  for (const status of [{ pending: true, unknown: false }, { pending: false, unknown: true }]) {
    let boundaries = 0, reviews = 0;
    const room = {
      denied: false, stale: false, history: { busy: false },
      undo: { stopCapturing() { boundaries++; } },
      demoScreenCrops: { view: { ...status, conflict: false, error: '' } },
      demoScreenReplacements: { view: { pending: false, unknown: false, conflict: false, error: '' },
        async review() { reviews++; throw Error('The blocked review must not run'); } },
    };
    // The minimal room verifies cross-family action admission, without transport.
    const actions = createDraftDemoScreenReplacementActions(() => room as unknown as Room);
    await expect(actions.reviewDemoScreenReplacement('01K6M000000000000000000001')).rejects.toThrow('Resolve the current Draft action first');
    expect(boundaries).toBe(0); expect(reviews).toBe(0);
  }
});
