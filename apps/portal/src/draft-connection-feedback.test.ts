import { expect, test } from 'bun:test';
import { draftConnectionFeedback, initialDraftConnectionFailure } from './draft-connection-feedback';
test('first transport pending, failure and repeated attempt never claim earlier sync or edits', () => {
    expect(draftConnectionFeedback('connecting', false, true, '')).toBe('');
    expect(draftConnectionFeedback('disconnected', false, true, '')).toBe(initialDraftConnectionFailure);
    expect(draftConnectionFeedback('connecting', false, false, initialDraftConnectionFailure)).toBe('');
    expect(draftConnectionFeedback('disconnected', false, false, '')).toBe(initialDraftConnectionFailure);
});
test('later loss distinguishes confirmed source from real unsynced changes', () => {
    expect(draftConnectionFeedback('disconnected', true, false, '')).toBe('Connection lost. Reconnect to confirm the shared Draft.');
    expect(draftConnectionFeedback('connecting', true, true, '')).toBe('Connection lost. Changes in this page need server confirmation.');
    expect(draftConnectionFeedback('connected', true, true, 'Still checking access')).toBe('Still checking access');
});
test('a pending transport cannot erase specific first-access or authorization errors', () => {
    for (const error of ['The connection could not be authorized. Checking current Draft access…', "We couldn't confirm Draft access. Retry connecting."]) {
        for (const status of ['connecting', 'disconnected', 'connected'] as const)
            expect(draftConnectionFeedback(status, false, false, error)).toBe(error);
    }
});
