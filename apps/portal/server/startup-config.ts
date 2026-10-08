import { isIP } from 'node:net';

export type StartupEnvironment = { NODE_ENV?: string; DATABASE_URL?: string; PUBLIC_BASE_URL?: string };

export function startupConfiguration(env: StartupEnvironment) {
  const production = env.NODE_ENV === 'production';
  const databaseUrl = env.DATABASE_URL?.trim() ? env.DATABASE_URL : undefined;
  if (production && !databaseUrl) throw new Error('Set DATABASE_URL for production startup.');
  const configured = env.PUBLIC_BASE_URL?.trim();
  if (!configured) {
    if (production) throw new Error('Set PUBLIC_BASE_URL to an HTTPS origin for production startup.');
    return { databaseUrl, publicOrigin: undefined };
  }
  const invalid = () => new Error('PUBLIC_BASE_URL must be an HTTP(S) origin without credentials, path, query or fragment.');
  let url: URL;
  try { url = new URL(configured); } catch { throw invalid(); }
  // Configuration is an origin, not a URL whose private suffix can be discarded.
  if (!/^https?:\/\/[^\\/?#@]+\/?$/i.test(configured) || !['http:', 'https:'].includes(url.protocol)
    || url.username || url.password || url.href !== `${url.origin}/`) throw invalid();
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && (production || !loopback)) {
    throw new Error('Use HTTPS for PUBLIC_BASE_URL outside local development.');
  }
  return { databaseUrl, publicOrigin: url.origin };
}


/** Validate the listener before a configured database can be connected or migrated. */
export function startupPort(value?: string): number {
  const port = Number(value?.trim() || 4000);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error('PORT must be an integer from 0 to 65535.');
  return port;
}

/** Same-host proxies use loopback; wider interfaces require explicit configuration. */
export function startupBindAddress(value?: string): string {
  if (value === undefined) return '127.0.0.1';
  const address = value.trim();
  if (address.length > 45 || address.includes('%') || !isIP(address))
    throw new Error('SERVER_BIND_ADDRESS must be an IPv4 or IPv6 address without a port or zone identifier.');
  return address;
}
