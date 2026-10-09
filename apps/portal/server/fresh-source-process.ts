import { readFile, readdir } from "node:fs/promises";

async function members(group: number) {
  const owned: number[] = [];
  for (const name of await readdir("/proc")) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const text = await readFile(`/proc/${name}/stat`, "utf8");
      const fields = text.slice(text.lastIndexOf(")") + 2).split(" ");
      if (Number(fields[2]) === group && fields[0] !== "Z") owned.push(Number(name));
    } catch { /* A concurrently exiting process is not an ownership claim. */ }
  }
  return owned;
}
async function bounded<T>(task: Promise<T>, duration: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([task, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), duration);
    })]);
  } finally { clearTimeout(timer); }
}
async function retire(group: number) {
  async function signal(value: NodeJS.Signals) {
    if (!(await members(group)).length) return;
    try { process.kill(-group, value); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error; }
  }
  await signal("SIGTERM");
  let until = Date.now() + 1_000;
  while ((await members(group)).length && Date.now() < until) await Bun.sleep(10);
  await signal("SIGKILL");
  until = Date.now() + 1_000;
  while ((await members(group)).length && Date.now() < until) await Bun.sleep(10);
  if ((await members(group)).length) throw new Error("Fresh process group retirement failed.");
}

// Test-owned Linux subprocess boundary. The deadline covers exit AND pipe EOF:
// an exited parent can leave an inherited pipe open in a surviving descendant.
export async function runFreshSourceProcess(options: {
  command: string[]; cwd: string; env: Record<string, string>; deadlineMs: number; maxBytes?: number;
}) {
  const child = Bun.spawn(options.command, { cwd: options.cwd, env: options.env, detached: true, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const readers = [child.stdout.getReader(), child.stderr.getReader()];
  const maxBytes = options.maxBytes ?? 4 * 1024 * 1024;
  async function collect(reader: ReadableStreamDefaultReader<Uint8Array>) {
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      for (;;) {
        const chunk = await reader.read(); if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > maxBytes) throw new Error("Fresh process diagnostic byte bound exceeded.");
        chunks.push(chunk.value);
      }
      return Buffer.concat(chunks, size).toString();
    } finally { reader.releaseLock(); }
  }
  const streams = Promise.all(readers.map(collect));
  const completion = Promise.all([child.exited, streams]);
  // Observe collection rejection even if teardown wins the deadline race.
  void completion.catch(() => {});
  try {
    const [exit, output] = await bounded(completion, options.deadlineMs, "Fresh process deadline exceeded.");
    return { pid: child.pid, exit, stdout: output[0]!, stderr: output[1]! };
  } finally {
    await retire(child.pid);
    // Cancellation is best-effort but settlement remains bounded; never wait on
    // an inherited pipe indefinitely after the installation deadline has expired.
    const cancelled = Promise.allSettled(readers.map(reader => reader.cancel().catch(() => {})));
    await bounded(Promise.allSettled([cancelled, completion]), 2_000, "Fresh process pipe cleanup failed.");
  }
}
