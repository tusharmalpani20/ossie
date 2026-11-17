import { expect, test } from 'bun:test';
import { resolvePortalDestination } from './portal-destination';

test('landing destinations use the deployment origin with an explicit landing override', () => {
  expect(resolvePortalDestination({ PUBLIC_BASE_URL: ' https://portal.example.test/ ' }, 'build')).toBe('https://portal.example.test');
  expect(resolvePortalDestination({ PUBLIC_BASE_URL: 'https://portal.example.test', VITE_APP_URL: 'https://preview.example.test:8443/' }, 'build')).toBe('https://preview.example.test:8443');
  expect(resolvePortalDestination({ PUBLIC_BASE_URL: 'https://portal.example.test', VITE_APP_URL: '  ' }, 'build')).toBe('https://portal.example.test');
});

test('development has a loopback fallback while an unconfigured build refuses to publish a wrong destination', () => {
  expect(resolvePortalDestination({}, 'serve')).toBe('http://localhost:5173');
  expect(() => resolvePortalDestination({}, 'build')).toThrow('Set PUBLIC_BASE_URL');
  for (const origin of ['http://localhost:5173', 'http://127.0.0.1:4000', 'http://[::1]:4000/']) {
    expect(resolvePortalDestination({ PUBLIC_BASE_URL: origin }, 'build')).toBe(new URL(origin).origin);
  }
});

test('unsafe or ambiguous destinations fail instead of silently falling back', () => {
  for (const origin of ['javascript:alert(1)', '//portal.example.test', 'http://portal.example.test', 'https://user:pass@portal.example.test',
    'https://portal.example.test/path', 'https://portal.example.test/?next=other', 'https://portal.example.test/#token=secret',
    'https://portal.example.test\\evil', 'not a URL']) {
    expect(() => resolvePortalDestination({ PUBLIC_BASE_URL: origin }, 'build')).toThrow();
  }
  expect(() => resolvePortalDestination({ PUBLIC_BASE_URL: 'https://portal.example.test', VITE_APP_URL: 'invalid' }, 'serve')).toThrow();
});
