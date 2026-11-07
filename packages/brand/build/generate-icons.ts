import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { brandIconFiles } from './assets';

for (const target of ['portal', 'extension'] as const) {
  const root = resolve(import.meta.dir, `../../../apps/${target}/public`);
  for (const file of await brandIconFiles(target)) {
    const output = resolve(root, file.fileName);
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, file.source);
  }
}
