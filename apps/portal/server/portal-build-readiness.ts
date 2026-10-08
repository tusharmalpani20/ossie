import { constants, type Stats } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const maxIndexBytes = 256 * 1024;
const maxManifestBytes = 2 * 1024 * 1024;
type Entry = { file: string; css: string[]; assets: string[]; imports: string[]; dynamicImports: string[]; isEntry: boolean };

function unavailable(): never { throw Error('Portal build unavailable'); }

function assetPath(value: unknown): string {
  if (typeof value !== 'string' || !/^assets\/[A-Za-z0-9_-][A-Za-z0-9._-]{0,254}$/.test(value)) unavailable();
  return value;
}

function strings(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 4096 || value.some(item => typeof item !== 'string' || !item || item.length > 2048)) unavailable();
  return value;
}

async function directoryIdentity(path: string, check: () => void): Promise<Stats> {
  check();
  const stat = await lstat(path);
  check();
  if (!stat.isDirectory() || stat.isSymbolicLink()) unavailable();
  return stat;
}

async function sameDirectory(path: string, original: Stats, check: () => void) {
  const current = await directoryIdentity(path, check);
  if (current.dev !== original.dev || current.ino !== original.ino) unavailable();
}

/** Nonblocking opens reject special files; bounded reads also detect size changes. */
async function readRegular(path: string, maximum: number | null, check: () => void): Promise<string | null> {
  check();
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    check();
    const stat = await file.stat();
    if (!stat.isFile() || !Number.isSafeInteger(stat.size) || stat.size < 1 || (maximum !== null && stat.size > maximum)) unavailable();
    const bytes = Buffer.alloc(maximum === null ? 1 : stat.size + 1);
    let size = 0;
    while (size < bytes.length) {
      check();
      const result = await file.read(bytes, size, bytes.length - size, null);
      if (!result.bytesRead) break;
      size += result.bytesRead;
    }
    check();
    if (maximum === null) {
      if (size !== 1) unavailable();
      return null;
    }
    if (size !== stat.size) unavailable();
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size));
  } finally { await file.close(); }
}

function manifestEntries(text: string): Map<string, Entry> {
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object' || Array.isArray(value)) unavailable();
  const pairs = Object.entries(value);
  if (!pairs.length || pairs.length > 2048) unavailable();
  const entries = new Map<string, Entry>();
  for (const [key, input] of pairs) {
    if (!key || key.length > 2048 || !input || typeof input !== 'object' || Array.isArray(input)) unavailable();
    const entry = input as Record<string, unknown>;
    if (entry.isEntry !== undefined && typeof entry.isEntry !== 'boolean') unavailable();
    entries.set(key, {
      file: assetPath(entry.file),
      css: strings(entry.css).map(assetPath),
      assets: strings(entry.assets).map(assetPath),
      imports: strings(entry.imports),
      dynamicImports: strings(entry.dynamicImports),
      isEntry: entry.isEntry === true,
    });
  }
  for (const entry of entries.values()) {
    if ([...entry.imports, ...entry.dynamicImports].some(key => !entries.has(key))) unavailable();
  }
  return entries;
}

async function checkBuild(index: string, check: () => void) {
  const root = dirname(index);
  const html = await readRegular(index, maxIndexBytes, check);
  const manifestRoot = join(root, '.vite'), assetsRoot = join(root, 'assets');
  const manifestDirectory = await directoryIdentity(manifestRoot, check);
  const manifest = await readRegular(join(manifestRoot, 'manifest.json'), maxManifestBytes, check);
  await sameDirectory(manifestRoot, manifestDirectory, check);
  const entries = manifestEntries(manifest!);
  const entry = entries.get('index.html');
  if (!entry?.isEntry) unavailable();
  const assets = new Set<string>();
  for (const item of entries.values()) {
    for (const asset of [item.file, ...item.css, ...item.assets]) {
      assets.add(asset);
      if (assets.size > 4096) unavailable();
    }
  }
  // Only static imports contribute initial styles; lazy chunks are still checked
  // for availability below without pretending their CSS is loaded by the index.
  const styles = new Set<string>(), visited = new Set<string>(), queue = ['index.html'];
  while (queue.length) {
    const key = queue.pop()!;
    if (visited.has(key)) continue;
    visited.add(key);
    const item = entries.get(key)!;
    item.css.forEach(css => styles.add(css));
    queue.push(...item.imports);
  }
  const scripts: string[] = [], linkedStyles: string[] = [];
  const href = (value: string | null) => assetPath(value?.startsWith('/') ? value.slice(1) : value);
  check();
  await new HTMLRewriter()
    .on('script', { element(element) {
      if (element.getAttribute('type')?.toLowerCase() === 'module') scripts.push(href(element.getAttribute('src')));
    } })
    .on('link', { element(element) {
      if (element.getAttribute('rel')?.toLowerCase().split(/\s+/).includes('stylesheet')) linkedStyles.push(href(element.getAttribute('href')));
    } }).transform(new Response(html!)).text();
  check();
  if (scripts.length !== 1 || scripts[0] !== entry.file || linkedStyles.length !== styles.size
    || new Set(linkedStyles).size !== linkedStyles.length || linkedStyles.some(css => !styles.has(css))) unavailable();
  const assetsDirectory = await directoryIdentity(assetsRoot, check);
  // Final-component NOFOLLOW does not protect parent directories. Reject stable
  // symlinks/replacements too; these pathname checks are not atomic deployment.
  for (const asset of assets) {
    await sameDirectory(assetsRoot, assetsDirectory, check);
    await readRegular(join(root, asset), null, check);
  }
  await sameDirectory(assetsRoot, assetsDirectory, check);
  await sameDirectory(manifestRoot, manifestDirectory, check);
}

/** One task owns its native handle until actual settlement, even after expiry. */
export function portalBuildReadinessProbe(index: string): (signal: AbortSignal) => Promise<void> {
  let pending: { work: Promise<void>; expired: boolean } | null = null;
  return async signal => {
    signal.throwIfAborted();
    let probe = pending;
    if (!probe) {
      probe = { work: Promise.resolve(), expired: false };
      pending = probe;
      const owner = probe;
      probe.work = checkBuild(index, () => {
        signal.throwIfAborted();
        if (owner.expired) unavailable();
      });
    }
    const active = probe;
    if (active.expired) unavailable();
    const expire = () => { active.expired = true; };
    signal.addEventListener('abort', expire, { once: true });
    try {
      await active.work;
      signal.throwIfAborted();
      if (active.expired) unavailable();
    } finally {
      signal.removeEventListener('abort', expire);
      if (pending === active) pending = null;
    }
  };
}
