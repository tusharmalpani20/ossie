import { expect } from 'bun:test';
import { readFile, readdir, readlink } from 'node:fs/promises';
import { join } from 'node:path';

// Native Settings interaction and positive process ownership shared by opt-in
// App tests. No profile preferences or privileged zoom APIs are written.
export type BrowserProcessIdentity = { pid: number; start: string };
export type BrowserZoomPorts = { browser: (...args: string[]) => Promise<string>; evaluate: (code: string) => Promise<any> };
async function processIdentity(pid: number) {
  try {
    const stat = await readFile(`/proc/${pid}/stat`, 'utf8');
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    return { pid, parent: Number(fields[1]), start: fields[19]!, args: (await readFile(`/proc/${pid}/cmdline`)).toString().split('\0') };
  } catch (error) {
    if (['ENOENT', 'ESRCH'].includes((error as NodeJS.ErrnoException).code ?? '')) return null;
    throw error;
  }
}
export async function observeBrowserZoomProfile(profile: string, evidence: string, prefix: string) {
  const lock = await readlink(join(profile, 'SingletonLock'));
  const pid = Number(lock.slice(lock.lastIndexOf('-') + 1)), main = await processIdentity(pid);
  if (!main?.args.includes(`--user-data-dir=${profile}`)) throw Error('Owned zoom profile process identity unavailable');
  expect(await readlink(`/proc/${pid}/ns/pid`)).toBe(await readlink('/proc/self/ns/pid'));
  const processes = (await Promise.all((await readdir('/proc')).filter(value => /^\d+$/.test(value)).map(value => processIdentity(Number(value))))).filter(value => value !== null);
  const owned = new Set([pid]);
  for (let changed = true; changed;) {
    changed = false;
    for (const item of processes) if (owned.has(item.parent) && !owned.has(item.pid)) { owned.add(item.pid); changed = true; }
  }
  const identities = processes.filter(item => owned.has(item.pid)).map(({ pid, start }) => ({ pid, start }));
  expect(identities.length).toBeGreaterThan(0);
  await Bun.write(join(evidence, `${prefix}-browser-live.json`), JSON.stringify({ profile, processes: identities, samePidNamespace: true }, null, 2));
  return identities;
}
export async function retireBrowserZoomProfile(profile: string, identities: BrowserProcessIdentity[], evidence: string, prefix: string) {
  if (!identities.length) throw Error('No positive owned zoom browser observation; private profile retained');
  const deadline = Date.now() + 5_000;
  while (true) {
    const remaining: number[] = [];
    for (const identity of identities) {
      const current = await processIdentity(identity.pid);
      if (current?.start === identity.start) remaining.push(identity.pid);
    }
    for (const pid of (await readdir('/proc')).filter(value => /^\d+$/.test(value))) {
      const current = await processIdentity(Number(pid));
      if (current?.args.includes(`--user-data-dir=${profile}`) && !remaining.includes(current.pid)) remaining.push(current.pid);
    }
    if (!remaining.length) {
      await Bun.write(join(evidence, `${prefix}-browser-retired.json`), JSON.stringify({ profile, observed: identities, remaining }, null, 2)); return;
    }
    if (Date.now() >= deadline) throw Error('Owned zoom browser retirement unproven; private profile retained');
    await Bun.sleep(25);
  }
}
export async function setBrowserPageZoom(ports: BrowserZoomPorts, evidence: string, prefix: string, percent: 100 | 200) {
  await ports.browser('open', 'chrome://settings/appearance');
  const snapshot = await ports.browser('snapshot', '-i');
  const ref = snapshot.split('\n').find(row => row.includes('- combobox "Page zoom" ['))?.match(/ref=(e\d+)/)?.[1];
  if (!ref) throw Error('Chrome Appearance Page zoom control unavailable');
  await ports.browser('select', `@${ref}`, percent === 200 ? '2' : '1');
  const selected = await ports.browser('snapshot', '-i');
  expect(selected).toContain(`- combobox "Page zoom" [expanded=false, ref=`);
  expect(selected.split('\n').find(row => row.includes('- combobox "Page zoom" ['))).toEndWith(`: ${percent}%`);
  expect(selected).toMatch(new RegExp(`option " ${percent}% " \\[selected, ref=`));
  await Bun.write(join(evidence, `${prefix}-settings-${percent}.txt`), selected);
  await ports.browser('screenshot', join(evidence, `${prefix}-settings-${percent}.png`));
}
export async function measureBrowserZoom(ports: BrowserZoomPorts, evidence: string, label: string, expectedWidth: 1280 | 640) {
  const value = await ports.evaluate(`({width:innerWidth,height:innerHeight,outerWidth,outerHeight,dpr:devicePixelRatio,
    visualViewport:{width:visualViewport.width,height:visualViewport.height,scale:visualViewport.scale},
    overflow:document.documentElement.scrollWidth>innerWidth,scrollY,scrollHeight:document.documentElement.scrollHeight})`);
  await Bun.write(join(evidence, `${label}-zoom.json`), JSON.stringify(value, null, 2));
  expect(value.width).toBe(expectedWidth); expect(value.height).toBe(expectedWidth === 640 ? 400 : 800);
  expect(value.outerWidth).toBe(1280); expect(value.dpr).toBe(expectedWidth === 640 ? 2 : 1);
  expect(value.visualViewport).toEqual({ width: expectedWidth, height: expectedWidth === 640 ? 400 : 800, scale: 1 });
  expect(value.overflow).toBe(false); return value;
}
