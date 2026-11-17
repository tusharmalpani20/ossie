type DestinationEnvironment = { VITE_APP_URL?: string; PUBLIC_BASE_URL?: string };

/** This is a public navigation origin, resolved at build/dev-server startup. */
export function resolvePortalDestination(env: DestinationEnvironment, command: 'build' | 'serve'): string {
  const configured = env.VITE_APP_URL?.trim() || env.PUBLIC_BASE_URL?.trim();
  if (!configured) {
    if (command === 'build') throw new Error('Set PUBLIC_BASE_URL (or VITE_APP_URL) to the portal origin before building the landing page.');
    return 'http://localhost:5173';
  }
  const invalid = () => new Error('The landing portal destination must be an HTTPS origin (or loopback HTTP), without credentials, path, query or fragment.');
  let url: URL;
  try { url = new URL(configured); } catch { throw invalid(); }
  if (!/^https?:\/\/[^\\/?#@]+\/?$/i.test(configured) || !['https:', 'http:'].includes(url.protocol)
    || url.username || url.password || url.href !== `${url.origin}/`) throw invalid();
  if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw invalid();
  return url.origin;
}
