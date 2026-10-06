import {expect,test} from 'bun:test';
import {mkdtemp,writeFile,mkdir,symlink,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fontNoticeResponse} from './font-notice-response';

test('public notices retain exact bytes, plain-text headers and HEAD metadata',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'ossie-font-notices-'));
 const bytes=new TextEncoder().encode('Copyright © Synthetic Font Authors\r\n\r\nPermission stays unchanged.\n');
 try{
  await writeFile(join(directory,'fontsource-variable-nunito.txt'),bytes);
  await writeFile(join(directory,'NOTICE.txt'),'Synthetic bundled notices\n');
  const request=new Request('https://ossie.example/font-licenses/fontsource-variable-nunito.txt');
  const response=await fontNoticeResponse(request,directory);
  expect(response.status).toBe(200);expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  expect(response.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  const head=await fontNoticeResponse(new Request(request,{method:'HEAD'}),directory);
  expect(head.status).toBe(200);expect(await head.text()).toBe('');expect(head.headers.get('Content-Length')).toBe(String(bytes.byteLength));
  const index=await fontNoticeResponse(new Request('https://ossie.example/font-licenses/NOTICE.txt'),directory);
  expect(await index.text()).toBe('Synthetic bundled notices\n');
 }finally{await rm(directory,{recursive:true,force:true});}
});

test('unavailable, unowned and encoded paths return generic 404 without SPA or private files',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'ossie-font-notices-'));
 try{
  await writeFile(join(directory,'private.txt'),'Do not expose');
  await mkdir(join(directory,'fontsource-directory.txt'));
  await symlink(join(directory,'private.txt'),join(directory,'fontsource-link.txt'));
  await writeFile(join(directory,'fontsource-empty.txt'),'');
  await writeFile(join(directory,'fontsource-large.txt'),new Uint8Array(131073));
  for(const path of ['fontsource-missing.txt','private.txt','fontsource-directory.txt','fontsource-link.txt','fontsource-empty.txt','fontsource-large.txt','../private.txt','%2e%2e/private.txt','%2Fprivate.txt','%4eOTICE.txt','fontsource-a%2etxt','nested/fontsource-a.txt','NOTICE.txt/extra','NOTICE.txt?download=1']){
   const response=await fontNoticeResponse(new Request(`https://ossie.example/font-licenses/${path}`),directory);
   expect(response.status).toBe(404);expect(await response.text()).toBe('Font notice unavailable.');
  }
  const post=await fontNoticeResponse(new Request('https://ossie.example/font-licenses/NOTICE.txt',{method:'POST'}),directory);
  expect(post.status).toBe(405);expect(post.headers.get('Allow')).toBe('GET, HEAD');
 }finally{await rm(directory,{recursive:true,force:true});}
});
