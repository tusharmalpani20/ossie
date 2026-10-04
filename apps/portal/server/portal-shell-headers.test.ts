import { expect, test } from 'bun:test';
import { portalShellHeaders } from './portal-shell-headers';
test('only the exact isolated private preview viewer allows same-origin framing',()=>{
 const path='/_preview/documents/01K6C0B4B6RKFZC8H4WDE8GJXY/links/01K6C0B4B6RKFZC8H4WDE8GJXZ';
 const headers=new Headers(portalShellHeaders(path));expect(headers.get('content-security-policy')).toBe("frame-ancestors 'self'");expect(headers.get('x-frame-options')).toBe('SAMEORIGIN');
 for(const invalid of [path+'/editor',path+'/',path.toLowerCase(),path.replace('/links/','/links/%30')]){const denied=new Headers(portalShellHeaders(invalid));expect(denied.get('content-security-policy')).toBe("frame-ancestors 'none'");expect(denied.get('x-frame-options')).toBe('DENY');}
});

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


test('only exact Demo preview shells permit same-origin framing; all malformed variants remain private',()=>{
 const path='/_preview/demos/01K6C0B4B6RKFZC8H4WDE8GJXY/links/01K6C0B4B6RKFZC8H4WDE8GJXZ';
 const headers=new Headers(portalShellHeaders(path));
 expect(headers.get('content-security-policy')).toBe("frame-ancestors 'self'");expect(headers.get('x-frame-options')).toBe('SAMEORIGIN');
 for(const invalid of [path+'/',path+'/editor',path+'\n',path.toLowerCase(),path.replace('/links/','/links/%30'),path.replace('01K','81K'),'/api'+path]){
  const denied=new Headers(portalShellHeaders(invalid));expect(denied.get('content-security-policy')).toBe("frame-ancestors 'none'");expect(denied.get('x-frame-options')).toBe('DENY');
 }
});
