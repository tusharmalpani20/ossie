import { readFile, readdir, readlink } from 'node:fs/promises';

// Linux-only test evidence; callers explicitly gate other platforms.
export async function listeningSockets(pid: number) {
  // Network tables include the namespace, so match real socket FDs owned by
  // this entry process before identifying its LISTEN address and kernel port.
  const descriptors = await readdir(`/proc/${pid}/fd`);
  const links = await Promise.all(descriptors.map(async descriptor => {
    try { return await readlink(`/proc/${pid}/fd/${descriptor}`); } catch { return ''; }
  }));
  const inodes = new Set(links.flatMap(link => link.match(/^socket:\[(\d+)\]$/)?.[1] ?? []));
  const sockets: { family: string; address: string; port: number }[] = [];
  for (const family of ['tcp', 'tcp6']) {
    const rows = (await readFile(`/proc/${pid}/net/${family}`, 'utf8')).trim().split('\n').slice(1);
    for (const row of rows) {
      const fields = row.trim().split(/\s+/);
      if (fields[3] !== '0A' || !inodes.has(fields[9]!)) continue;
      const [address, port] = fields[1]!.split(':');
      sockets.push({ family, address: address!, port: Number.parseInt(port!, 16) });
    }
  }
  return sockets;
}

