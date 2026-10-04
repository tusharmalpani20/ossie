import { expect, test } from 'bun:test';
import { portalShellHeaders } from './portal-shell-headers';

test('only exact public Link shells permit website framing', () => {
  const publicHeaders = new Headers(portalShellHeaders('/ossie-team/onboarding/share/first-run'));
  expect(publicHeaders.get('content-security-policy')).toBe('frame-ancestors *');
  expect(publicHeaders.has('x-frame-options')).toBeFalse();
  expect(publicHeaders.get('referrer-policy')).toBe('no-referrer');
  expect(publicHeaders.get('cache-control')).toBe('no-store');
  for (const path of ['/', '/projects/first-run', '/extension/connect', '/api/auth/session',
    '/ossie-team/onboarding/share/first-run/editor', '/ossie-team/onboarding/share/%66irst-run']) {
    const headers = new Headers(portalShellHeaders(path));
    expect(headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    expect(headers.get('x-frame-options')).toBe('DENY');
  }
});
