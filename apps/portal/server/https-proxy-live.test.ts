import { describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { decodeDraft, documentEmbedUrl } from '@ossie/shared';

import { listeningSockets } from './owned-listening-sockets';

const configured = Bun.env.OSSIE_HTTPS_TEST_DATABASE_URL;
const entry = fileURLToPath(new URL('./index.ts', import.meta.url));
const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
type Client = { cookie: string };
type Child = Bun.Subprocess<'ignore', 'pipe', 'pipe'>;

// Opt-in, operator-provisioned database only. This exercises the production entry
// behind a real TLS proxy, separately from native extension/browser trust proof.
describe.skipIf(!configured)('production entry through an isolated HTTPS nginx proxy', () => {
  test('secure sessions, canonical URLs, wss editing and immutable public media survive proxying', async () => {
    let target: URL;
    try { target = new URL(configured!); } catch { throw Error('Use an explicitly provisioned isolated local HTTPS database.'); }
    const database = target.pathname.slice(1);
    if (!/^ossie_https_116_[a-f0-9]{32}$/.test(database)
      || !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
      || !['postgres:', 'postgresql:'].includes(target.protocol) || (target.port || '5432') !== '5432' || target.search)
      throw Error('Use an explicitly provisioned isolated local HTTPS database.');
    const db = new SQL({ url: configured!, max: 1 });
    const root = await mkdtemp('/tmp/ossie-https-proxy-116-');
    const evidence = await mkdtemp('/tmp/ossie-https-evidence-116-');
    const children: Child[] = [];
    const drains: Promise<string>[] = [];
    let connection: ReturnType<typeof connect> | undefined;
    let upstream = '', origin = '';
    let certificate = '';
    let proxyDiagnostics: Promise<string> | undefined;
    const mediaRoot = join(root, 'media');
    const browserSession = `ossie-https-116-${crypto.randomUUID().slice(0, 8)}`;
    let browserStarted = false;

    async function command(args: string[]) {
      const child = Bun.spawn(args, { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
      const timer = setTimeout(() => child.kill('SIGKILL'), 35_000);
      let stdout: string, stderr: string, code: number;
      try { [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]); }
      finally { clearTimeout(timer); if (child.exitCode === null) child.kill('SIGKILL'); await child.exited; }
      if (code) {
        if (args[0] === 'agent-browser' && !stderr.includes(configured!) && !stdout.includes(configured!))
          await writeFile(join(evidence, 'browser-command-failure.txt'), `Command: ${args.find(a => ['open', 'fill', 'click', 'find', 'wait', 'close'].includes(a)) ?? 'browser'}\nstdout:\n${stdout}\nstderr:\n${stderr}\n`);
        throw Error(`Owned acceptance command ${args[0]} failed; private diagnostics withheld.`);
      }
      return { stdout, stderr };
    }
    function spawn(args: string[], env: Record<string, string>) {
      const child = Bun.spawn(args, { cwd: root, env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
      children.push(child); drains.push(new Response(child.stderr).text()); return child;
    }
    async function wait(check: () => boolean | Promise<boolean>, label: string) {
      const deadline = Date.now() + 12_000;
      while (!await check()) { if (Date.now() > deadline) throw Error(`Timed out: ${label}`); await Bun.sleep(30); }
    }
    async function http(path: string, init: RequestInit = {}) {
      // Trust only this test's ephemeral CA, retaining hostname/certificate checks.
      return fetch(origin + path, { ...init, tls: { ca: certificate, rejectUnauthorized: true }, signal: AbortSignal.timeout(8000) });
    }
    async function request(path: string, client: Client = { cookie: '' }, body?: object, headers: Record<string, string> = {}) {
      const response = await http(path, { method: body ? 'POST' : 'GET', headers: {
        cookie: client.cookie, ...(body ? { origin, 'content-type': 'application/json' } : {}), ...headers,
      }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const cookie = response.headers.get('set-cookie'); if (cookie) client.cookie = cookie.split(';')[0]!;
      return { status: response.status, data: await response.json(), cookie };
    }
    async function extension(path: string, credential: string, body: object) {
      const response = await http('/api/extension' + path, { method: 'POST', headers: {
        authorization: `Bearer ${credential}`, 'content-type': 'application/json',
      }, body: JSON.stringify(body) });
      return { status: response.status, data: await response.json() };
    }
    function connect(client: Client, id: string) {
      const Socket = WebSocket as unknown as new (url: string, options: {
        headers: Record<string, string>; tls: { ca: string; rejectUnauthorized: boolean };
      }) => WebSocket;
      class AuthSocket extends Socket { constructor(url: string) { super(url, {
        headers: { cookie: client.cookie, origin }, tls: { ca: certificate, rejectUnauthorized: true },
      }); } }
      const socket = new HocuspocusProviderWebsocket({ url: origin.replace('https:', 'wss:') + `/api/collaboration/${id}/1`,
        WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
      const doc = new Y.Doc({ gc: false });
      const provider = new HocuspocusProvider({ websocketProvider: socket, name: `draft:${id}:1`, document: doc, token: '', flushDelay: false });
      provider.attach();
      return { doc, provider, async ready() { await wait(() => provider.isSynced && !provider.hasUnsyncedChanges, 'authenticated wss synchronization'); },
        close() { provider.destroy(); socket.destroy(); doc.destroy(); } };
    }
    async function durable(id: string) {
      const row = (await db`SELECT encoded_state,projection,revision FROM content_drafts WHERE content_id=${id}`)[0]!;
      const draft = decodeDraft(new Uint8Array(row.encoded_state)); expect(draft).toEqual(row.projection); return { row, draft };
    }
    async function browser(...args: string[]) {
      const { stdout } = await command(['agent-browser', '--session', browserSession, ...args]); return stdout;
    }
    try {
      expect((await db`SELECT current_database() AS name`)[0].name).toBe(database);
      if ((await db`SELECT tablename FROM pg_tables WHERE schemaname='public'`).length)
        throw Error('HTTPS acceptance requires an empty operator-provisioned database.');
      expect(await db`SELECT extname FROM pg_extension WHERE extname='ulid'`).toHaveLength(1);
      const reserved = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response('owned reservation') });
      const proxyPort = reserved.port; reserved.stop(true); origin = `https://127.0.0.1:${proxyPort}`;
      const child = spawn([process.execPath, entry], { NODE_ENV: 'production', DATABASE_URL: configured!,
        PUBLIC_BASE_URL: origin, MEDIA_ROOT: mediaRoot, MEDIA_MAX_FILE_BYTES: '1048576', PORT: '0' });
      const reader = child.stdout.getReader(); let output = '';
      const timer = setTimeout(() => child.kill('SIGKILL'), 20_000);
      try {
        for (;;) {
          const chunk = await reader.read(); if (chunk.done) throw Error('Production entry exited before listening; private diagnostics withheld.');
          output += new TextDecoder().decode(chunk.value);
          const match = output.match(/Ossie Bun server listening on http:\/\/127\.0\.0\.1:(\d+)/);
          if (match) { upstream = `http://127.0.0.1:${match[1]}`; break; }
        }
      } finally { clearTimeout(timer); reader.releaseLock(); }
      drains.push((async () => {
        const remaining = child.stdout.getReader(); let text = '';
        try { for (;;) { const chunk = await remaining.read(); if (chunk.done) return text; text += new TextDecoder().decode(chunk.value); } }
        finally { remaining.releaseLock(); }
      })());
      if (process.platform === 'linux') {
        const sockets = await listeningSockets(child.pid);
        expect(sockets).toEqual([{ family: 'tcp', address: '0100007F', port: Number(new URL(upstream).port) }]);
        await writeFile(join(evidence, 'production-owned-listener148.json'), JSON.stringify(sockets, null, 2));
      }
      const cert = join(root, 'certificate.pem'), key = join(root, 'private-key.pem');
      await command(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert,
        '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1,DNS:localhost']);
      await command(['chmod', '600', key, cert]);
      certificate = await Bun.file(cert).text();
      expect((await stat(key)).mode & 0o777).toBe(0o600);
      const config = join(root, 'nginx.conf');
      const template = await Bun.file(new URL('../../../ops/nginx.conf.example', import.meta.url)).text();
      await mkdir(join(root, 'nginx-temp'), { mode: 0o700 });
      await writeFile(config, template.replace('pid /run/nginx.pid;', `pid ${root}/nginx.pid;`)
        .replace('listen 443 ssl;', `listen 127.0.0.1:${proxyPort} ssl;`)
        .replace('server_name ossie.example;', 'server_name localhost;')
        .replace('/etc/ossie/tls/fullchain.pem', cert).replace('/etc/ossie/tls/privkey.pem', key)
        .replace('http://127.0.0.1:4000', upstream).replaceAll('/srv/ossie/nginx', join(root, 'nginx-temp')), { mode: 0o600 });
      const proxy = spawn(['/usr/bin/nginx', '-p', root + '/', '-c', config, '-g', 'daemon off;'], {});
      proxyDiagnostics = drains.at(-1);
      drains.push(new Response(proxy.stdout).text());
      let tlsFailure = '';
      try { await wait(async () => {
        if (proxy.exitCode !== null) throw Error('Owned nginx exited before TLS readiness.');
        return http('/api/ready').then(r => r.status === 200, error => {
          tlsFailure = typeof error?.code === 'string' ? error.code : 'TLS request failed'; return false;
        });
      }, 'TLS readiness'); }
      finally { if (tlsFailure) await writeFile(join(evidence, 'tls-failure-code.txt'), tlsFailure); }
      expect(await fetch(origin + '/api/health', { signal: AbortSignal.timeout(2000) }).then(() => true, () => false)).toBe(false);
      expect((await http('/api/health')).status).toBe(200);
      const migrations = (await readdir(new URL('./migrations/', import.meta.url))).filter(name => /^\d+.*\.sql$/.test(name)).sort();
      expect((await db`SELECT name FROM schema_migrations ORDER BY name`).map((r: { name: string }) => r.name)).toEqual(migrations);
      expect(migrations).toHaveLength(72);
      expect((await stat(mediaRoot)).mode & 0o777).toBe(0o700);
      const shell = await http('/'); const html = await shell.text();
      expect(shell.status).toBe(200); expect(shell.headers.get('x-frame-options')).toBe('DENY');
      expect(shell.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
      const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)].map(match => match[1]!);
      expect(assets.length).toBeGreaterThan(1);
      for (const asset of assets) { const response = await http(asset); expect(response.status).toBe(200); expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(100); }
      for (const notice of ['/font-licenses/NOTICE.txt', '/data-licenses/UNICODE-LICENSE.txt', '/data-licenses/UNICODE-NOTICE.txt']) {
        const response = await http(notice); expect(response.status).toBe(200); expect(response.headers.get('content-type')).toContain('text/plain');
        expect((await response.text()).length).toBeGreaterThan(50);
      }
      const owner = { cookie: '' }, stranger = { cookie: '' };
      const signupBody = { name: 'HTTPS author', email: 'https116@example.test', password: 'synthetic-password-123', confirmation: 'synthetic-password-123' };
      expect((await request('/api/auth/signup', owner, signupBody, { origin: 'https://foreign.invalid' })).status).toBe(403);
      expect(Number((await db`SELECT count(*) AS total FROM users`)[0].total)).toBe(0);
      const signup = await request('/api/auth/signup', owner, signupBody); expect(signup.status).toBe(201);
      expect(signup.cookie).toContain('; Secure'); expect(signup.cookie).toContain('; HttpOnly'); expect(signup.cookie).toContain('; SameSite=Lax');
      expect((await request('/api/auth/signup', stranger, { ...signupBody, name: 'HTTPS stranger', email: 'stranger116@example.test' })).status).toBe(201);
      const org = await request('/api/organizations', owner, { name: 'HTTPS workspace', slug: 'https-workspace' }); expect(org.status).toBe(201);
      const organizationId = org.data.activeOrganizationId;
      const invite = await request(`/api/organizations/${organizationId}/invitations`, owner, { role: 'member', operationId: crypto.randomUUID() });
      expect(invite.status).toBe(201); expect(new URL(invite.data.url).origin).toBe(origin);
      const project = await request(`/api/organizations/${organizationId}/projects`, owner, { name: 'HTTPS project', slug: 'https-project' }); expect(project.status).toBe(201);
      const projectId = project.data.project.id as string;
      const libraryBytes = await sharp({ create: { width: 40, height: 30, channels: 4, background: '#22aabb' } }).png().toBuffer();
      const libraryUpload = await http(`/api/projects/${projectId}/media/uploads/${crypto.randomUUID()}?filename=library.png`, {
        method: 'POST', headers: { cookie: owner.cookie, origin, 'content-type': 'image/png' }, body: libraryBytes,
      });
      expect(libraryUpload.status).toBe(201);
      const libraryAsset = (await libraryUpload.json()).asset;
      const libraryOriginal = await http(`/api/projects/${projectId}/media/${libraryAsset.id}/original`, { headers: { cookie: owner.cookie } });
      expect(libraryOriginal.status).toBe(200); expect(hash(new Uint8Array(await libraryOriginal.arrayBuffer()))).toBe(hash(libraryBytes));
      const discovery = await request('/.well-known/ossie'); expect(discovery.status).toBe(200); expect(discovery.data.instance.origin).toBe(origin);
      const credential = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url');
      const instanceId = discovery.data.instance.id;
      expect((await request('/api/extension/authorizations', owner, { instanceId, operationId: crypto.randomUUID(), code,
        codeChallenge: createHash('sha256').update(verifier).digest('base64url'), credentialDigest: hash(credential) })).status).toBe(201);
      expect((await extension('/session/exchange', credential, { instanceId, code, codeVerifier: verifier, credential })).status).toBe(201);
      const start = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId: crypto.randomUUID(), kind: 'demo' }); expect(start.status).toBe(201);
      const sessionId = start.data.captureSession.id;
      const bytes = await sharp({ create: { width: 800, height: 600, channels: 4, background: '#7542ce' } }).png().toBuffer();
      const form = new FormData(); form.set('screenshot', new File([new Uint8Array(bytes)], 'https.png', { type: 'image/png' }));
      form.set('metadata', JSON.stringify({ instruction: 'Finish this HTTPS walkthrough', pageTitle: 'Synthetic HTTPS page', sourceUrl: 'https://example.test/workflow',
        viewport: { width: 800, height: 600 }, click: { x: .5, y: .5 }, target: { tag: 'button', role: 'button' }, capturedAt: new Date().toISOString() }));
      const upload = await http(`/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`, { method: 'POST', headers: { authorization: `Bearer ${credential}` }, body: form });
      expect(upload.status).toBe(201); const uploaded = await upload.json(); const assetId = uploaded.asset.id as string;
      const finish = await extension(`/capture-sessions/${sessionId}/finish`, credential, { operationId: crypto.randomUUID(), revision: 2,
        destination: { type: 'new', kind: 'demo' }, title: 'HTTPS walkthrough', summary: 'Actual TLS proxy acceptance.',
        actions: [{ actionId: uploaded.action.id, instruction: 'Finish this HTTPS walkthrough', altText: 'Synthetic purple image' }] });
      expect(finish.status).toBe(201); const id = finish.data.content.id as string;
      connection = connect(owner, id); await connection.ready();
      const refusedUpgrade = await http(`/api/collaboration/${id}/1`, { headers: {
        cookie: owner.cookie, origin: 'https://foreign.invalid', upgrade: 'websocket', connection: 'Upgrade',
        'sec-websocket-key': randomBytes(16).toString('base64'), 'sec-websocket-version': '13',
      } });
      expect(refusedUpgrade.status).toBe(403);
      const title = connection.doc.getMap('draft').get('title') as Y.Text;
      const before = (await durable(id)).row.revision;
      connection.doc.transact(() => { title.delete(0, title.length); title.insert(0, 'Edited through authenticated wss'); });
      await wait(async () => (await durable(id)).row.revision > before, 'wss edit persisted'); await connection.ready();
      const saved = await durable(id); expect(saved.draft.title).toBe('Edited through authenticated wss');
      expect((await db`SELECT id FROM content_history WHERE content_id=${id} AND revision=${saved.row.revision}`)).toHaveLength(1);
      expect((await request(`/api/contents/${id}`, stranger)).status).toBe(404);
      const privatePath = `/api/projects/${projectId}/media/${assetId}/original`;
      expect((await http(privatePath)).status).toBe(401);
      expect((await http(privatePath, { headers: { cookie: stranger.cookie } })).status).toBe(404);
      const privateImage = await http(privatePath, { headers: { cookie: owner.cookie } }); expect(privateImage.status).toBe(200);
      expect(hash(new Uint8Array(await privateImage.arrayBuffer()))).toBe(hash(bytes));
      const publication = await request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, owner,
        { generation: 1, revision: saved.row.revision, draftDigest: hash(JSON.stringify(saved.draft)) }); expect(publication.status).toBe(200);
      const publicationId = publication.data.operation.publication.id;
      const link = await request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, owner,
        { publicationId, name: 'HTTPS share', slug: 'https-walkthrough', expiresAt: null }); expect(link.status).toBe(200);
      const publicPath = '/api/public/links/https-workspace/https-project/https-walkthrough';
      const copy = await request(publicPath); expect(copy.status).toBe(200); expect(copy.data.draft).toEqual(saved.draft);
      const publicImage = await http(`${publicPath}/media/${assetId}/original`); expect(publicImage.status).toBe(200);
      expect(hash(new Uint8Array(await publicImage.arrayBuffer()))).toBe(hash(bytes));
      const sharedPath = '/https-workspace/https-project/share/https-walkthrough';
      const publicShell = await http(sharedPath); expect(publicShell.headers.get('content-security-policy')).toBe('frame-ancestors *');
      expect(publicShell.headers.has('x-frame-options')).toBe(false);
      const embed = documentEmbedUrl(origin, { organizationSlug: 'https-workspace', projectSlug: 'https-project', linkSlug: 'https-walkthrough' }, 'current');
      expect(new URL(embed).origin).toBe(origin); expect((await http(new URL(embed).pathname + new URL(embed).search)).status).toBe(200);
      const pinned = await durable(id);
      connection.doc.transact(() => { title.insert(title.length, ' — later Draft only'); });
      await wait(async () => (await durable(id)).row.revision > pinned.row.revision, 'post-Publish draft saved');
      expect((await request(publicPath)).data.draft).toEqual(saved.draft);
      const publicationClaims: { asset_id: string }[] = await db`SELECT asset_id::text FROM media_references WHERE reference_kind='publication' AND reference_id=${publicationId}`;
      expect(publicationClaims).toEqual([{ asset_id: assetId }]);
      if (Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1') {
        browserStarted = true;
        // Separate browser bypass, confined to this owned disposable session.
        await writeFile(join(evidence, 'browser-phase.txt'), 'Launching owned browser on about:blank');
        await browser('--ignore-https-errors', 'open', 'about:blank');
        await writeFile(join(evidence, 'browser-phase.txt'), 'Navigating owned browser to actual HTTPS production portal');
        await browser('open', origin);
        await browser('snapshot', '-i');
        await browser('find', 'role', 'button', 'click', '--name', 'Sign in', '--exact');
        await browser('fill', '#email', signupBody.email);
        await browser('fill', '#password', signupBody.password);
        await browser('click', 'button[type="submit"]');
        await browser('wait', '--text', 'Choose your Organization');
        await browser('snapshot', '-i');
        await browser('find', 'role', 'button', 'click', '--name', 'Open Workspace menu', '--exact');
        await browser('wait', '--text', 'Workspace menu');
        await browser('snapshot', '-i');
        await browser('find', 'role', 'combobox', 'click', '--name', 'Organization', '--exact');
        await browser('snapshot', '-i');
        await browser('find', 'role', 'option', 'click', '--name', 'HTTPS workspace · Admin', '--exact');
        await browser('wait', '--text', 'HTTPS workspace');
        for (const width of [1280, 390]) {
          await browser('set', 'viewport', String(width), '844');
          expect(JSON.parse(await browser('eval', 'document.documentElement.scrollWidth<=innerWidth'))).toBe(true);
          await browser('screenshot', join(evidence, `app-${width}.png`), '--full');
        }
        await browser('cookies', 'clear'); await browser('open', embed); await browser('wait', '.public-demo-page');
        await browser('wait', '--fn', '!!document.querySelector(".demo-screen-image img")?.complete&&document.querySelector(".demo-screen-image img").naturalWidth===800');
        expect(JSON.parse(await browser('eval', 'document.body.textContent.includes("Edited through authenticated wss")&&!document.body.textContent.includes("later Draft only")'))).toBe(true);
        for (const width of [1280, 390]) {
          await browser('set', 'viewport', String(width), '844');
          expect(JSON.parse(await browser('eval', 'document.documentElement.scrollWidth<=innerWidth'))).toBe(true);
          await browser('screenshot', join(evidence, `embed-${width}.png`), '--full');
        }
      }
      await writeFile(join(evidence, 'result.json'), JSON.stringify({ database, migrations: migrations.length,
        actualProductionEntry: true, proxy: 'nginx', canonicalOrigin: origin, authenticatedWss: true,
        publicImmutableMedia: true, browser: browserStarted, certificate: 'ephemeral CA explicitly trusted by HTTPS/wss; default trust rejects; browser-only bypass',
        nativeExtension: false }, null, 2));
    } finally {
      try { if (browserStarted) await browser('close'); }
      finally {
        connection?.close();
        for (const child of [...children].reverse()) { if (child.exitCode === null) child.kill('SIGTERM'); }
        const deadline = setTimeout(() => { for (const child of children) if (child.exitCode === null) child.kill('SIGKILL'); }, 3000);
        try { await Promise.all(children.map(child => child.exited)); } finally { clearTimeout(deadline); }
        const diagnostics = await Promise.all(drains);
        const nginxDiagnostics = await proxyDiagnostics;
        if (nginxDiagnostics && !nginxDiagnostics.includes(configured!)) await writeFile(join(evidence, 'nginx-stderr.log'), nginxDiagnostics);
        const upstreamLive = upstream ? await fetch(upstream + '/api/health', { signal: AbortSignal.timeout(500) }).then(() => true, () => false) : false;
        const proxyLive = origin && certificate ? await http('/api/health').then(() => true, () => false) : false;
        await db.close(); await rm(root, { recursive: true, force: true });
        console.info('HTTPS acceptance cleanup', JSON.stringify({ database, root, evidence, browserSession, listeners: [upstream, origin] }));
        expect(upstreamLive).toBe(false); expect(proxyLive).toBe(false);
        if (diagnostics.some(text => text.includes(configured!))) throw Error('Child disclosed private database configuration.');
      }
    }
  }, 120_000);
});
