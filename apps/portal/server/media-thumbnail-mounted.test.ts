import {afterAll,beforeAll,expect,test} from "bun:test";
import {mkdtemp,rm,symlink} from "node:fs/promises";
import {resolve} from "node:path";
import {build} from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import {runFreshSourceProcess} from "./fresh-source-process";
const enabled=Bun.env.OSSIE_BROWSER_ACCEPTANCE==="1",native=enabled?test:test.skip;
const session=`ossie-media-thumbnail-${crypto.randomUUID().slice(0,8)}`;
let root:string,server:ReturnType<typeof Bun.serve>,started=false,allowed=true,failing=true,holdAuthority=false;let releaseAuthority:(()=>void)|null=null;
let holdImage=false;const imageReleases:(()=>void)[]=[];let checks=0;const requests:{asset:string;retry:string|null}[]=[];
async function browser(...args:string[]){started=true;const r=await runFreshSourceProcess({command:["agent-browser","--session",session,...args],cwd:resolve('.'),env:{PATH:Bun.env.PATH??''},deadlineMs:30000,maxBytes:1024*1024});if(r.exit)throw Error(r.stderr||r.stdout);return r.stdout;}
async function ev(code:string){return JSON.parse(await browser('eval','-b',Buffer.from(code).toString('base64')));}
async function fresh(){await browser('open',server.url.href);await browser('wait','--text','Preview unavailable for Failed asset.');}
beforeAll(async()=>{if(!enabled)return;root=await mkdtemp('/tmp/ossie-thumbnail-');await symlink(resolve('apps/portal/node_modules'),`${root}/node_modules`);
await Bun.write(`${root}/fixture.tsx`,`import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{MediaThumbnailPreview}from'${resolve('apps/portal/src/MediaThumbnailPreview.tsx')}';import{VirtualList}from'@ossie/ui/components/virtual-list';import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/media.css')}';const check=()=>fetch('/authority').then(r=>r.ok);function App(){const [disabled,setDisabled]=useState(false),[visible,setVisible]=useState(true);window.fixtureDisabled=setDisabled;window.fixtureVisible=setVisible;return <main style={{padding:24}}><h1>Thumbnail recovery fixture</h1>{visible&&<VirtualList items={['failed','healthy']} getKey={v=>v} label="Media assets" total={2} renderItem={asset=><article className="media-card"><MediaThumbnailPreview src={'/thumbnail/'+asset} name={asset==='failed'?'Failed asset':'Healthy asset'} disabled={disabled} checkAuthority={check}/><div><button className="project-name">{asset==='failed'?'Failed asset':'Healthy asset'}</button><p>Original image/png · 800 × 600 px</p></div></article>}/>}</main>}createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);`);
await Bun.write(`${root}/index.html`,'<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
await build({configFile:false,root,logLevel:'warn',plugins:[react(),tailwindcss()],resolve:{alias:{react:resolve('apps/portal/node_modules/react'),'react-dom':resolve('apps/portal/node_modules/react-dom'),tailwindcss:resolve('apps/portal/node_modules/tailwindcss')}},build:{outDir:`${root}/dist`}});
server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(req){const u=new URL(req.url);if(u.pathname==='/authority'){checks++;if(holdAuthority)await new Promise<void>(r=>releaseAuthority=r);return new Response(null,{status:allowed?200:404});}if(u.pathname.startsWith('/thumbnail/')){const asset=u.pathname.split('/').at(-1)!;requests.push({asset,retry:u.searchParams.get('previewRetry')});if(asset==='failed'&&holdImage)await new Promise<void>(r=>imageReleases.push(r));if(asset==='failed'&&failing)return new Response(null,{status:503});return new Response('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="purple"/></svg>',{headers:{'Content-Type':'image/svg+xml'}});}const file=Bun.file(`${root}/dist${u.pathname==='/'?'/index.html':u.pathname}`);return await file.exists()?new Response(file):new Response('Not found',{status:404});}});
},60000);
afterAll(async()=>{if(!enabled)return;try{releaseAuthority?.();for(const release of imageReleases)release();if(started)await browser('close');}finally{server?.stop(true);if(root)await rm(root,{recursive:true,force:true});}});
native('manual retry stays scoped, preserves keyboard focus and metadata, and recovers one failed asset',async()=>{
 await fresh();const before=requests.length;
 await browser('snapshot','-i');await browser('find','role','button','click','--name','Retry preview for Failed asset','--exact');await browser('wait','--text','Preview unavailable for Failed asset.');
 expect(requests.length).toBe(before+1);expect(requests.at(-1)).toEqual({asset:'failed',retry:'1'});expect(checks).toBeGreaterThan(1);
 failing=false;await browser('focus','.media-preview-recovery button');await browser('press','Space');await browser('wait','--text','Preview restored for Failed asset.');
 expect(await ev("document.activeElement.getAttribute('aria-label')")).toBe('Reload preview for Failed asset');
 expect(requests.at(-1)).toEqual({asset:'failed',retry:'2'});expect(requests.filter(r=>r.asset==='healthy').length).toBe(1);
 expect(await ev("document.querySelectorAll('button button,button a').length")).toBe(0);expect(await ev("document.querySelectorAll('.media-thumbnail img').length")).toBe(2);
 expect(await ev("document.body.innerText.includes('Original image/png · 800 × 600 px')")).toBe(true);
 await browser('press','Tab');expect(await ev("(document.activeElement.ariaLabel||document.activeElement.textContent)")).toBe('Failed asset');
 for(const[w,h]of[[1280,800],[768,1024],[1024,768],[390,844]]){await browser('set','viewport',String(w),String(h));expect(await ev("document.documentElement.scrollWidth<=innerWidth")).toBe(true);}
 allowed=false;const beforeDeniedRefresh=requests.length;await browser('focus','.media-preview-recovery button');await browser('press','Space');await browser('wait','--fn',"document.querySelector('.media-preview-recovery button').getAttribute('aria-disabled')==='false'");
 expect(await ev("document.querySelector('.media-preview-recovery [role=status]').textContent")).toBe('Preview unavailable for Failed asset.');expect(requests.length).toBe(beforeDeniedRefresh);

},45000);
native('authority denial prevents a new thumbnail attempt without claiming the original was deleted',async()=>{
 failing=true;allowed=true;await fresh();allowed=false;const count=requests.length;
 await browser('snapshot','-i');await browser('find','role','button','click','--name','Retry preview for Failed asset','--exact');await browser('wait','--fn',"document.querySelector('.media-preview-recovery button').getAttribute('aria-disabled')==='false'");
 expect(requests.length).toBe(count);expect(await ev("document.body.innerText.includes('Preview unavailable') && !document.body.innerText.includes('deleted')")).toBe(true);
},30000);

native('disabled or unmounted rows cannot issue a late retry after authority completes',async()=>{
 for(const retire of ['disabled','unmounted']){allowed=true;failing=true;await fresh();const count=requests.length;holdAuthority=true;
 await browser('snapshot','-i');await browser('find','role','button','click','--name','Retry preview for Failed asset','--exact');
 await browser('wait','--fn',"document.querySelector('.media-preview-recovery button').getAttribute('aria-disabled')==='true'");
 await ev(retire==='disabled'?"window.fixtureDisabled(true)":"window.fixtureVisible(false)");
 for(let i=0;i<50&&!releaseAuthority;i++)await Bun.sleep(10);expect(releaseAuthority).not.toBeNull();releaseAuthority?.();releaseAuthority=null;holdAuthority=false;
 if(retire==='disabled')await browser('wait','--fn',"!document.querySelector('.media-card-preview').getAttribute('aria-busy') || document.querySelector('.media-card-preview').getAttribute('aria-busy')==='false'");
 else await browser('wait','--fn',"!document.querySelector('.media-thumbnail')");
 expect(requests.length).toBe(count);
 }
},30000);

native('a stalled authority check times out and its late success cannot start an image retry',async()=>{
 allowed=true;failing=true;await fresh();const count=requests.length;holdAuthority=true;
 await ev("(()=>{const original=window.setTimeout;window.setTimeout=(fn,delay,...args)=>original(fn,delay===30000?50:delay,...args);return true})()");
 await browser('snapshot','-i');await browser('find','role','button','click','--name','Retry preview for Failed asset','--exact');
 await browser('wait','--fn',"document.querySelector('.media-preview-recovery button').getAttribute('aria-disabled')==='false'");
 expect(await ev("document.querySelector('.media-card-preview').getAttribute('aria-busy')")).toBe('false');
 expect(releaseAuthority).not.toBeNull();releaseAuthority?.();releaseAuthority=null;holdAuthority=false;
 await browser('snapshot','-i');expect(requests.length).toBe(count);
},30000);

native('timed-out image response cannot finish a newer held retry',async()=>{
 allowed=true;failing=true;holdImage=false;await fresh();failing=false;holdImage=true;
 await ev("(()=>{window.fixtureTimeout=window.setTimeout;window.setTimeout=(fn,delay,...args)=>window.fixtureTimeout(fn,delay===30000?50:delay,...args);return true})()");
 await browser('snapshot','-i');await browser('find','role','button','click','--name','Retry preview for Failed asset','--exact');
 await browser('wait','--fn',"document.querySelector('.media-preview-recovery button').getAttribute('aria-disabled')==='false'");
 await ev("window.setTimeout=window.fixtureTimeout");
 await browser('snapshot','-i');await browser('find','role','button','click','--name','Retry preview for Failed asset','--exact');
 for(let i=0;i<100&&imageReleases.length<2;i++)await Bun.sleep(10);expect(imageReleases.length).toBe(2);
 imageReleases.shift()?.();await browser('snapshot','-i');
 expect(await ev("document.querySelector('.media-card-preview').getAttribute('aria-busy')")).toBe('true');
 imageReleases.shift()?.();holdImage=false;await browser('wait','--text','Preview restored for Failed asset.');
 expect(await ev("document.querySelector('.media-card-preview').getAttribute('aria-busy')")).toBe('false');
},30000);
