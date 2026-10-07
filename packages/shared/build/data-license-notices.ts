import { readFile } from 'node:fs/promises';

/** Build-only: retained dataset notices must not depend on minifier comment policy. */
export function dataLicenseNotices() {
  return {
    name: 'ossie-data-license-notices',
    apply: 'build' as const,
    async generateBundle(this: { emitFile(asset: { type: 'asset'; fileName: string; source: Uint8Array }): string }) {
      for (const name of ['UNICODE-LICENSE.txt', 'UNICODE-NOTICE.txt']) {
        const bytes = await readFile(new URL(`../${name}`, import.meta.url));
        if (!bytes.length) throw new Error('The Unicode distribution notice is empty.');
        this.emitFile({ type: 'asset', fileName: `data-licenses/${name}`, source: new Uint8Array(bytes) });
      }
    },
  };
}
