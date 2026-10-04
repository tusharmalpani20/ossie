import { parseDocumentPreviewPath, parseDemoPreviewPath, parsePublicLinkPath } from '@ossie/shared';

/** Public content permits hosts; the isolated private viewer permits only this portal. */
export function portalShellHeaders(pathname: string): HeadersInit {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    ...(parsePublicLinkPath(pathname)
      ? { 'Content-Security-Policy': 'frame-ancestors *' }
      : parseDocumentPreviewPath(pathname) || parseDemoPreviewPath(pathname)
        ? { 'Content-Security-Policy': "frame-ancestors 'self'", 'X-Frame-Options': 'SAMEORIGIN' }
        : { 'Content-Security-Policy': "frame-ancestors 'none'", 'X-Frame-Options': 'DENY' }),
  };
}
