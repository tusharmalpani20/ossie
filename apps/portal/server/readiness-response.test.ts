import { expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { portalBuildReadinessProbe } from "./portal-build-readiness";
import { databaseReadinessProbe, readinessResponse } from "./readiness-response";

async function builtPortal(index: string) {
  const root = dirname(index);
  await mkdir(join(root, '.vite'), { recursive: true });
  await mkdir(join(root, 'assets'), { recursive: true });
  await writeFile(join(root, 'assets', 'entry.js'), 'export {};');
  await writeFile(join(root, 'assets', 'entry.css'), 'body {}');
  await writeFile(join(root, '.vite', 'manifest.json'), JSON.stringify({
    'index.html': { isEntry: true, file: 'assets/entry.js', css: ['assets/entry.css'] },
  }));
  await writeFile(index, '<!doctype html><script type="module" src="/assets/entry.js"></script><link rel="stylesheet" href="/assets/entry.css">');
}

test("readiness withholds ready when the portal shell cannot be served", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ossie-readiness-089-"));
  const index = join(directory, "index.html");
  try {
    for (const setup of [async () => {}, async () => writeFile(index, ""), async () => {
      await rm(index); await mkdir(index);
    }]) {
      await setup();
      const response = await readinessResponse(async () => {}, portalBuildReadinessProbe(index));
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ status: "portal_build_unavailable" });
    }
    await rm(index, { recursive: true });
    await builtPortal(index);
    const ready = await readinessResponse(async () => {}, portalBuildReadinessProbe(index));
    expect(ready.status).toBe(200);
    expect(await ready.json()).toEqual({ status: "ready" });
    // The check observes loss after startup rather than caching a ready fact.
    await rm(index);
    expect((await readinessResponse(async () => {}, portalBuildReadinessProbe(index))).status).toBe(503);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("readiness preserves database failure priority and omits private failures", async () => {
  const index = "/synthetic-private-installation/missing-index.html";
  const missing = await readinessResponse(null, portalBuildReadinessProbe(index));
  expect(missing.status).toBe(503);
  expect(await missing.json()).toEqual({ status: "missing_database_config" });
  const unavailable = await readinessResponse(async () => { throw new Error("synthetic-private-connection"); }, portalBuildReadinessProbe(index));
  expect(unavailable.status).toBe(503);
  expect(await unavailable.json()).toEqual({ status: "database_unavailable" });
});

test("reachable SQL and built shell cannot report ready after collaboration ownership is lost", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ossie-readiness-117-"));
  const index = join(directory, "index.html");
  let checks = 0;
  try {
    await builtPortal(index);
    const collaboration = async () => { checks++; throw Error("synthetic-private-lease-details"); };
    const response = await readinessResponse(async () => {}, portalBuildReadinessProbe(index), collaboration);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "collaboration_unavailable" });
    expect(checks).toBe(1);
    const databaseDown = await readinessResponse(async () => { throw Error("synthetic-private-SQL"); }, portalBuildReadinessProbe(index), collaboration);
    expect(databaseDown.status).toBe(503);
    expect(await databaseDown.json()).toEqual({ status: "database_unavailable" });
    expect(checks).toBe(1);
    const recovered = await readinessResponse(async () => {}, portalBuildReadinessProbe(index), async () => {});
    expect(recovered.status).toBe(200);
    expect(await recovered.json()).toEqual({ status: "ready" });
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("a stalled database readiness check returns unavailable and aborts its probe", async () => {
  let signal: AbortSignal | undefined;
  const query = deferredQuery(), probe = databaseReadinessProbe(() => query.query);
  const pending = readinessResponse((received: AbortSignal) => {
    signal = received;
    return probe(received);
  }, portalBuildReadinessProbe("/synthetic-private-installation/missing-index.html"));
  let timer: ReturnType<typeof setTimeout>;
  const expired = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 3500); });
  try {
    const response = await Promise.race([pending, expired]);
    expect(response).not.toBeNull();
    expect(response!.status).toBe(503);
    expect(await response!.json()).toEqual({ status: "database_unavailable" });
    expect(signal?.aborted).toBe(true);
    expect(query.cancellations).toBe(1);
  } finally { clearTimeout(timer!); query.resolve(); }
}, 5000);

test("database and collaboration share one deadline and a stalled ownership check cannot report ready", async () => {
  const query = deferredQuery();
  let signal: AbortSignal | undefined;
  let started = 0;
  const before = performance.now();
  const response = await readinessResponse(async () => { await Bun.sleep(1500); },
    portalBuildReadinessProbe("/synthetic-private-installation/missing-index.html"), async received => {
      signal = received; started++; await query.query;
    });
  try {
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "collaboration_unavailable" });
    expect(started).toBe(1);
    expect(signal?.aborted).toBe(true);
    expect(performance.now() - before).toBeLessThan(3500);
  } finally { query.resolve(); }
}, 5000);

function deferredQuery() {
  let resolve!: () => void, reject!: (reason: Error) => void, cancellations = 0;
  const query = Object.assign(new Promise<void>((yes, no) => { resolve = yes; reject = no; }), {
    cancel() { cancellations++; },
  });
  return { query, resolve, reject, get cancellations() { return cancellations; } };
}

test("concurrent probes share one query and retain a timed-out slot until actual late settlement", async () => {
  const first = deferredQuery(), next = deferredQuery();
  let starts = 0;
  const probe = databaseReadinessProbe(() => (++starts === 1 ? first : next).query);
  const own = new AbortController(), peer = new AbortController();
  const a = probe(own.signal), b = probe(peer.signal);
  // Attach rejection handlers before testing late success of the timed-out query.
  const outcomes = [a, b].map(result => result.then(() => null, reason => reason));
  expect(starts).toBe(1);
  own.abort(); peer.abort();
  expect(first.cancellations).toBe(1);
  await expect(probe(new AbortController().signal)).rejects.toThrow('unavailable');
  expect(starts).toBe(1);
  first.resolve();
  for (const outcome of await Promise.all(outcomes)) {
    expect(outcome).toBeInstanceOf(Error); expect(outcome.message).toContain('unavailable');
  }
  const recovered = probe(new AbortController().signal);
  expect(starts).toBe(2); next.resolve(); await recovered;
});

test("late query rejection and cancellation errors do not release a still-pending slot", async () => {
  const query = deferredQuery();
  query.query.cancel = () => { throw new Error('synthetic-private-cancellation'); };
  let starts = 0;
  const probe = databaseReadinessProbe(() => { starts++; return query.query; });
  const controller = new AbortController(), pending = probe(controller.signal);
  const outcome = pending.then(() => null, reason => reason);
  expect(() => controller.abort()).not.toThrow();
  await expect(probe(new AbortController().signal)).rejects.toThrow('unavailable');
  expect(starts).toBe(1);
  query.reject(new Error('synthetic-private-query'));
  const rejection = await outcome; expect(rejection).toBeInstanceOf(Error); expect(rejection.message).toBe('synthetic-private-query');
  const cancelled = new AbortController(); cancelled.abort();
  await expect(probe(cancelled.signal)).rejects.toThrow();
  expect(starts).toBe(1);
});

test('live media failure withholds ready without leaking paths, and a restored probe may recover', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ossie-readiness-120-'));
  const index = join(directory, 'index.html');
  let mediaChecks = 0;
  const media = async () => { mediaChecks++; throw Error('synthetic-private-storage-path'); };
  try {
    await builtPortal(index);
    const failed = await readinessResponse(async () => {}, portalBuildReadinessProbe(index), async () => {}, media);
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ status: 'media_storage_unavailable' });
    expect(mediaChecks).toBe(1);
    const databaseDown = await readinessResponse(async () => { throw Error('private SQL'); }, portalBuildReadinessProbe(index), async () => {}, media);
    expect(await databaseDown.json()).toEqual({ status: 'database_unavailable' });
    expect(mediaChecks).toBe(1);
    const leaseDown = await readinessResponse(async () => {}, portalBuildReadinessProbe(index), async () => { throw Error('private lease'); }, media);
    expect(await leaseDown.json()).toEqual({ status: 'collaboration_unavailable' });
    expect(mediaChecks).toBe(1);
    const recovered = await readinessResponse(async () => {}, portalBuildReadinessProbe(index), async () => {}, async () => {});
    expect(recovered.status).toBe(200); expect(await recovered.json()).toEqual({ status: 'ready' });
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('filesystem readiness shares the service deadline and late success cannot produce ready', async () => {
  let release!: () => void, signal: AbortSignal | undefined;
  const held = new Promise<void>(resolve => { release = resolve; });
  const started = performance.now();
  try {
    const response = await readinessResponse(async () => {}, portalBuildReadinessProbe('/synthetic-private-index'), async () => {}, async current => {
      signal = current; await held;
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'media_storage_unavailable' });
    expect(signal?.aborted).toBe(true);
    expect(performance.now() - started).toBeLessThan(3500);
  } finally { release(); }
}, 5000);

test('portal artifact checks share the service deadline and late success cannot report ready', async () => {
  let release!: () => void, signal: AbortSignal | undefined;
  const held = new Promise<void>(resolve => { release = resolve; });
  const before = performance.now();
  try {
    const response = await readinessResponse(async () => {}, async current => {
      signal = current; await held;
    }, async () => {}, async () => {});
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'portal_build_unavailable' });
    expect(signal?.aborted).toBe(true);
    expect(performance.now() - before).toBeLessThan(3500);
  } finally { release(); }
}, 5000);
