import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { dataLicenseNotices } from './data-license-notices';

test('build hook emits exactly both Unicode notices with unchanged source bytes',async()=>{
 const plugin=dataLicenseNotices(),emitted:{type:'asset';fileName:string;source:Uint8Array}[]=[];
 expect(plugin.apply).toBe('build');
 await plugin.generateBundle.call({emitFile(asset){emitted.push(asset);return asset.fileName;}});
 expect(emitted.map(asset=>asset.fileName)).toEqual(['data-licenses/UNICODE-LICENSE.txt','data-licenses/UNICODE-NOTICE.txt']);
 for(const asset of emitted){expect(asset.type).toBe('asset');expect(asset.source).toEqual(new Uint8Array(await readFile(new URL(`../${asset.fileName.split('/')[1]}`,import.meta.url))));}
});
