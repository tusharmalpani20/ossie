import { parsePublicLinkPath } from '@ossie/shared';

/** Public content can be embedded; every authenticated shell remains unframeable. */
export function portalShellHeaders(pathname: string): HeadersInit {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    ...(parsePublicLinkPath(pathname)
      ? { 'Content-Security-Policy': 'frame-ancestors *' }
      : { 'Content-Security-Policy': "frame-ancestors 'none'", 'X-Frame-Options': 'DENY' }),
  };
}
