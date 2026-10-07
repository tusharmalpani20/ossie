import {expect,test} from 'bun:test';
import {mkdtemp,writeFile,mkdir,symlink,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {dataNoticeResponse} from './data-notice-response';
const names=['UNICODE-LICENSE.txt','UNICODE-NOTICE.txt'];
const request=(path:string,method='GET')=>new Request(`https://ossie.example/data-licenses/${path}`,{method});

test('exact Unicode artifacts retain source bytes, text MIME, nosniff and HEAD length',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'ossie-data-notices-'));
 try{for(const name of names){const bytes=await readFile(new URL(`../../../packages/shared/${name}`,import.meta.url));await writeFile(join(directory,name),bytes);
  const response=await dataNoticeResponse(request(name),directory);expect(response.status).toBe(200);expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array(bytes));
  expect(response.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');expect(response.headers.get('Content-Length')).toBe(String(bytes.length));
  const head=await dataNoticeResponse(request(name,'HEAD'),directory);expect(head.status).toBe(200);expect(await head.text()).toBe('');expect(head.headers.get('Content-Length')).toBe(String(bytes.length));
 }}finally{await rm(directory,{recursive:true,force:true});}
});
test('missing, encoded, unrelated, query and nested paths return only generic 404',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'ossie-data-notices-'));
 try{await writeFile(join(directory,'private.txt'),'Private');
  for(const path of [...names,'private.txt','NOTICE.txt','UNICODE-LICENSE.txt?download=1','UNICODE-LICENSE.txt/extra','nested/UNICODE-LICENSE.txt','%55NICODE-LICENSE.txt','UNICODE-LICENSE%2etxt','%2FUNICODE-LICENSE.txt','../private.txt','%2e%2e/private.txt']){
   const response=await dataNoticeResponse(request(path),directory);expect(response.status).toBe(404);expect(await response.text()).toBe('Data notice unavailable.');expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  }
  const head=await dataNoticeResponse(request(names[0]!,'HEAD'),directory);expect(head.status).toBe(404);expect(await head.text()).toBe('');
  for(const method of ['POST','PUT','DELETE']){const response=await dataNoticeResponse(request(names[0]!,method),directory);expect(response.status).toBe(405);expect(response.headers.get('Allow')).toBe('GET, HEAD');}
 }finally{await rm(directory,{recursive:true,force:true});}
});
test('symlinks, directories, empty and oversized notice files are never delivered',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'ossie-data-notices-')),outside=await mkdtemp(join(tmpdir(),'ossie-data-outside-'));
 try{await writeFile(join(outside,names[0]!), 'Private outside');await symlink(join(outside,names[0]!),join(directory,names[0]!));await mkdir(join(directory,names[1]!));
  for(const name of names)expect((await dataNoticeResponse(request(name),directory)).status).toBe(404);
  await rm(join(directory,names[0]!));await writeFile(join(directory,names[0]!), '');expect((await dataNoticeResponse(request(names[0]!),directory)).status).toBe(404);
  await writeFile(join(directory,names[0]!),new Uint8Array(131073));expect((await dataNoticeResponse(request(names[0]!),directory)).status).toBe(404);
  const alias=join(outside,'alias');await symlink(directory,alias);expect((await dataNoticeResponse(request(names[0]!),alias)).status).toBe(404);
 }finally{await rm(directory,{recursive:true,force:true});await rm(outside,{recursive:true,force:true});}
});
