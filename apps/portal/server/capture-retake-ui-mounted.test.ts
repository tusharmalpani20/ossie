import {beforeAll,afterAll,expect,test} from 'bun:test';
import {mkdtemp,rm,symlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
// Real CaptureReview/Retake controls and images, synthetic Chrome/controller receipts.
// Does not claim native extension permission, tab recording, SQL or server authorization.
const enabled=Bun.env.OSSIE_BROWSER_ACCEPTANCE==='1',nativeTest=enabled?test:test.skip;
const session=`ossie-retake-ui-122-${crypto.randomUUID().slice(0,8)}`;
let root:string,evidence:string,server:ReturnType<typeof Bun.serve>;
async function browser(...args:string[]){const p=Bun.spawn(['agent-browser','--session',session,...args],{stdout:'pipe',stderr:'pipe'});const[out,err,code]=await Promise.all([new Response(p.stdout).text(),new Response(p.stderr).text(),p.exited]);if(code)throw Error(err||out);return out;}
async function evaluate(code:string){return JSON.parse(await browser('eval','-b',Buffer.from(code).toString('base64')));}
async function click(name:string){await browser('snapshot','-i');await browser('find','role','button','click','--name',name,'--exact');}
async function wait(text:string){await browser('wait','--fn',`document.body.textContent.includes(${JSON.stringify(text)}) || [...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')===${JSON.stringify(text)})`);}
async function reset(mode='ready'){await evaluate(`fixture.reset('${mode}')`);await wait('Retake Step');}
async function describeScreenshot(description:string){
 await browser('find','text','Capture details','click','--exact');
 await browser('find','label','Screenshot description','fill',description);
}
async function readyChoice(){await browser('wait','--fn',"!![...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Use retake'&&!b.disabled)");}
beforeAll(async()=>{
 if(!enabled)return;
 root=await mkdtemp('/tmp/ossie-retake-mounted-122-');evidence=await mkdtemp('/tmp/ossie-retake-evidence-122-');
 await symlink(resolve('apps/extension/node_modules'),`${root}/node_modules`);const repo=resolve('.');
 await Bun.write(`${root}/fixture.tsx`, `import React,{useState} from '${repo}/apps/extension/node_modules/react/index.js';
import {createRoot} from '${repo}/apps/extension/node_modules/react-dom/client.js';
import {flushSync} from '${repo}/apps/extension/node_modules/react-dom/index.js';
import {CaptureReview} from '${repo}/apps/extension/src/CaptureReview.tsx';
import {CaptureControls} from '${repo}/apps/extension/src/CaptureControls.tsx';
import '${repo}/packages/ui/src/styles/globals.css';import '${repo}/apps/extension/src/capture.css';
const id=n=>'01K6M00000000000000000000'+n,op='abcdef01-2345-0000-0000-123456789abc';
const scope={instanceId:id(1),origin:'http://localhost:4301',instanceLabel:'Ossie local',actorId:id(2),organizationId:id(3),organizationName:'Product team',projectId:id(4),projectName:'Website redesign',kind:'document'};
const connection={instance:{id:scope.instanceId,origin:scope.origin,protocolMajor:1,capture:true},user:{id:scope.actorId},sessionExpiresAt:'2099-01-01T00:00:00.000Z'};
const original={id:id(6),assetId:id(7),sequence:1,instruction:'Select Website redesign',pageTitle:'Your projects',sourceUrl:'https://example.com/projects',viewport:{width:100,height:80},click:{x:.25,y:.4},capturedAt:'2026-10-08T10:12:00.000Z'};
const candidate={...original,id:id(8),assetId:id(9),sequence:2,click:{x:.6,y:.25},capturedAt:'2026-10-08T10:16:00.000Z'};
const canvas=document.createElement('canvas');canvas.width=100;canvas.height=80;const ctx=canvas.getContext('2d');ctx.fillStyle='#e9e4ff';ctx.fillRect(0,0,100,80);ctx.fillStyle='#1f0f4d';ctx.fillText('Website redesign',4,24);const oldImage=canvas.toDataURL();ctx.fillStyle='#fff3c5';ctx.fillRect(0,0,100,80);ctx.fillStyle='#1f0f4d';ctx.fillText('Launch planning',4,45);const newImage=canvas.toDataURL();canvas.width=80;canvas.height=80;const incompatibleImage=canvas.toDataURL();
const baseline=()=>({scope,session:{id:id(5),state:'paused',revision:2,confirmedCount:1,contentId:null},status:'reviewing',pending:false,finishUnknown:false,canRetake:true,error:null,shortcut:null,saved:null});
const f=window.fixture={mode:'ready',state:baseline(),log:[],choices:[],denied:0,private:true};
function confirm(){f.state.pending=false;f.state.status='reviewing';f.state.session.confirmedCount=2;f.state.retake.pending=null;f.state.retake.results=[{sourceActionId:id(6),candidateActionId:id(8),operationId:op,choice:null}];}
window.chrome={runtime:{sendMessage:async m=>{f.log.push(structuredClone(m));
 if(m.action==='captureState')return{ok:true,data:structuredClone(f.state)};
 if(m.action==='captureFinishDestinationReview')return{ok:true,data:structuredClone(f.destinationReview)};
 if(m.action==='captureFinish')return{ok:true,data:{...f.state,status:'saved',saved:{id:id('A'),kind:f.state.scope.kind,title:'Existing Draft',portalPath:'/projects/'+id(4)}}};
 if(m.action==='capturePause'||m.action==='captureResume'){f.state.status=m.action==='capturePause'?'paused':'recording';f.state.session.state=m.action==='capturePause'?'paused':'active';return{ok:true,data:structuredClone(f.state)};}
 if(m.action==='captureContinueOnTab'){f.state.status='recording';f.state.session.state='active';f.state.canContinueOnTab=false;return{ok:true,data:structuredClone(f.state)};}
 if(m.action==='captureActions' && f.failMetadata){f.failMetadata=false;return{ok:false,status:503,error:'Review temporarily unavailable'};}
 if(m.action==='captureDiscard'){f.state=null;return{ok:true,data:null};}
 if(m.action==='captureActions'){const rows=f.state.session.confirmedCount===2?[original,candidate]:[original];return{ok:true,data:{items:rows,total:rows.length,totalAll:rows.length,page:1,pageSize:25}};}
 if(m.action==='capturePreview'){if(f.mode==='preview403')return{ok:false,status:403,error:'Access lost'};if(f.mode==='preview-switch'&&m.actionId===id(8))return new Promise(resolve=>f.failPreview=()=>resolve({ok:false,error:'The second screenshot could not be loaded.'}));return{ok:true,data:{dataUrl:m.actionId===id(8)?(f.mode==='imageMismatch'?incompatibleImage:newImage):oldImage,source:{width:f.mode==='mismatch'&&m.actionId===id(8)?99:f.mode==='dpr'?200:100,height:f.mode==='dpr'?160:80}}};}
 if(m.action==='captureArmRetake'){f.arm=structuredClone(m);f.state.retake={review:m.review,pending:{sourceActionId:m.sourceActionId,operationId:op},results:[]};f.state.status='recording';return{ok:true,data:structuredClone(f.state)};}
 if(m.action==='captureCancelRetake'){f.state.retake.pending=null;f.state.status='reviewing';return{ok:true,data:structuredClone(f.state)};}
 if(m.action==='captureCheck'){confirm();return{ok:true,data:structuredClone(f.state)};}
 if(m.action==='captureChooseRetake'){if(f.mode==='held')return new Promise(r=>f.deny=()=>r({ok:false,status:403,error:'Access lost'}));f.choices.push(structuredClone(m));const row=f.state.retake.results[0];row.choice=m.choice;if(m.choice==='candidate'){f.state.retake.review.actions[0]={actionId:id(8),...m.replacement};f.state.retake.review.selectedActionId=id(8);}return{ok:true,data:structuredClone(f.state)};}
 throw Error('Unexpected broker command '+m.action);
}}};
const root=createRoot(document.getElementById('root'));
function App(){const[state,setState]=useState(f.state),[privateView,setPrivate]=useState(true);f.setState=setState;return <><header>Ossie · synthetic capture broker</header><p>Ossie local · Product team · Website redesign</p>{f.mode.startsWith('controls')?<CaptureControls connection={f.mode==="controlsSignedOut"?null:connection} connectionDisabled={false} onBlocked={()=>{}} onHasRecord={()=>{}} onRefreshConnection={()=>{}}/>:privateView?<CaptureReview capture={state} connection={connection} disabled={false} onFinish={p=>f.finish=p} onBack={()=>{}} onError={()=>{}} onState={s=>{f.state=s;setState(s)}}/>:<p>Check access to the original capture.</p>}</>}
f.reset=(mode='ready')=>{flushSync(()=>root.render(null));f.mode=mode;f.state=baseline();if(mode.startsWith('controls-')){f.state.status=mode.slice(9);f.state.session.state=mode==='controls-recording'?'active':'paused';f.state.pending=mode==='controls-interrupted';}f.log=[];f.choices=[];if(mode==='restart'||mode==='restartArmed')f.state.canRetake=false;if(mode==='restartArmed')f.state.retake={review:{title:'Website redesign',summary:'',actions:[{actionId:id(6),instruction:original.instruction,altText:'Original screenshot description'}],excluded:[],selectedActionId:id(6)},pending:{sourceActionId:id(6),operationId:op},results:[]};if(mode==='controlsPaused'){f.state.retake={review:{title:'Website redesign',summary:'',actions:[{actionId:id(6),instruction:original.instruction,altText:'Original screenshot description'}],excluded:[],selectedActionId:id(6)},pending:{sourceActionId:id(6),operationId:op},results:[]};confirm();f.state.status='paused';f.state.canRetake=false;}flushSync(()=>root.render(<App/>));};
f.pending=()=>{f.state.pending=true;f.state.status='interrupted';flushSync(()=>f.setState(structuredClone(f.state)));};
f.confirm=()=>{confirm();flushSync(()=>f.setState(structuredClone(f.state)));};
f.restoreCapture=(status,count,capability)=>{f.state.status=status;f.state.session.confirmedCount=count;
  f.state.canResume=capability;f.state.pending=false;flushSync(()=>root.render(null));flushSync(()=>root.render(<App/>));};
f.preparePreviewSwitch=()=>{f.state.session.confirmedCount=2;f.resetReview();};
f.resetReview=()=>{flushSync(()=>root.render(null));flushSync(()=>root.render(<App/>));};
f.openNewReview=(kind)=>{f.finish=null;f.state.scope={...scope,kind};f.resetReview();};
f.openExistingReview=(kind)=>{
  const placement=kind==='demo'?{chapterId:id('B'),nextScreenId:null,previousScreenId:id('C')}
    :{nextBlockId:null,previousBlockId:id('C'),sectionId:id('B')};
  const destination={type:'existing',kind,contentId:id('A'),expectedGeneration:1,expectedRevision:1,placement};
  f.state.scope={...scope,kind,destination};
  f.destinationReview={captureSessionId:id(5),captureRevision:2,confirmedCount:1,
    destination:{...destination,expectedRevision:2},
    review:{content:{id:id('A'),projectId:id(4),kind,title:'Existing Draft',generation:1,revision:2},
      gap:{kind,parent:{id:id('B'),title:'Original group',position:1},position:2,
        previous:{id:id('C'),type:kind==='demo'?'screen':'step',title:'First item',position:1,ordinal:1},next:null}}};
  f.resetReview();
};
f.selectPreview=(index)=>{const outline=document.querySelector('.capture-review-outline');outline.open=true;
  flushSync(()=>outline.querySelectorAll('.capture-order-choice')[index].click());
  return document.querySelector('.capture-reviewed-action').textContent;
};
f.reset();`);
 await Bun.write(`${root}/index.html`,'<!doctype html><html data-ossie-theme="ossie-pop"><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>body{margin:0;padding:14px;max-width:420px;font-family:var(--font-body);color:var(--foreground);background:var(--background)}header{font-weight:800;padding-bottom:14px;border-bottom:2px solid var(--border)}#root>p{margin:16px 0}</style></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
 await build({configFile:false,root,logLevel:'warn',plugins:[react(),tailwindcss()],resolve:{alias:{react:resolve('apps/extension/node_modules/react'),'react-dom':resolve('apps/extension/node_modules/react-dom')}},build:{outDir:`${root}/dist`}});
 server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(req){const path=new URL(req.url).pathname,file=Bun.file(`${root}/dist${path==='/'?'/index.html':path}`);return await file.exists()?new Response(file):new Response('Not found',{status:404});}});
 console.info(`Retake synthetic broker fixture ${server.url.href}; evidence ${evidence}`);await browser('open',server.url.href);await wait('Retake Step');
},60000);
afterAll(async()=>{if(!enabled)return;try{await browser('close');}finally{server?.stop(true);if(root)await rm(root,{recursive:true,force:true});}console.info(`Browser/listener/fixture removed. Retained nonsecret screenshot evidence ${evidence}`);});
async function arm(){await click('Retake Step');await wait('Start retake');await click('Start retake');await wait('Ready for one retake click');}
nativeTest('actual Review retains edited input and requires one explicit screenshot choice at420/320',async()=>{
 for(const width of [420,320]){
  await browser('set','viewport',String(width),'844');await reset();
  expect(await evaluate("document.body.textContent.includes('Include source link')")).toBe(false);
  await browser('find','label','Instruction','fill','Edited Website redesign instruction');
  await describeScreenshot('Original screenshot description');
  await click('Retake Step');await wait('Start retake');expect(await evaluate("fixture.log.filter(m=>m.action==='captureArmRetake').length")).toBe(0);
  await browser('screenshot',`${evidence}/preflight-${width}.png`);await click('Start retake');await wait('Ready for one retake click');
  expect(await evaluate('fixture.arm.review.actions[0].instruction')).toBe('Edited Website redesign instruction');
  await browser('screenshot',`${evidence}/armed-${width}.png`);
  await evaluate('fixture.confirm()');await readyChoice();expect(await evaluate('fixture.choices.length')).toBe(0);
  expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  for(let index=0;index<2;index++){
   await browser('press','Tab');
   expect(await evaluate("({tag:document.activeElement.tagName,label:document.activeElement.textContent,open:document.activeElement.parentElement.open})")).toEqual({tag:'SUMMARY',label:'Capture details',open:false});
  }
  for(const name of ['Keep original','Use retake']){
   await browser('press','Tab');
   const focus=await evaluate("(()=>{const b=document.activeElement,r=b.getBoundingClientRect(),parents=[];for(let p=b.parentElement;p;p=p.parentElement){const c=getComputedStyle(p);if(/auto|scroll|hidden|clip/.test(c.overflowY)){const q=p.getBoundingClientRect();parents.push({top:q.top,bottom:q.bottom});}}return{name:b.getAttribute('aria-label')||b.textContent,top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height,viewport:{width:innerWidth,height:innerHeight},parents}})()");
   expect(focus.name).toBe(name);expect(focus.top).toBeGreaterThanOrEqual(0);expect(focus.bottom).toBeLessThanOrEqual(focus.viewport.height);expect(focus.height).toBeGreaterThanOrEqual(44);expect(focus.left).toBeGreaterThanOrEqual(0);expect(focus.right).toBeLessThanOrEqual(focus.viewport.width);
   for(const parent of focus.parents){expect(focus.top).toBeGreaterThanOrEqual(parent.top);expect(focus.bottom).toBeLessThanOrEqual(parent.bottom);}
   await Bun.write(`${evidence}/focus-${name.replaceAll(' ','-')}-${width}.json`,JSON.stringify(focus));
  }
  expect(await evaluate("(()=>{const b=[...document.querySelectorAll('button')].filter(b=>['Use retake','Keep original'].includes(b.getAttribute('aria-label')||b.textContent));return b.every(x=>x.getBoundingClientRect().height>=44)})()")).toBe(true);
  await browser('screenshot',`${evidence}/comparison-${width}.png`);await click('Use retake');await wait('Screenshot description');
  expect(await evaluate('fixture.choices[0].replacement.altText')).toBe('');expect(await evaluate('fixture.choices[0].replacement.includeSourceLink')).toBe(false);expect(await evaluate("document.getElementById('capture-review-altText').value")).toBe('');
  expect(await evaluate("document.getElementById('capture-review-instruction').value")).toBe('Edited Website redesign instruction');
  expect(await evaluate('fixture.state.retake.review.actions.length')).toBe(1);
 }
},60000);
nativeTest('new Document and Demo drafts finish without entering title, summary or description',async()=>{
 for(const [kind,title,unit,width] of [['document','Untitled Document','Step',320],['demo','Untitled Demo','Screen',420]] as const){
  await browser('set','viewport',String(width),'844');
  await reset();await evaluate(`fixture.openNewReview('${kind}')`);await wait(`Retake ${unit}`);
  expect(await evaluate("!!document.querySelector('#capture-review-title,#capture-review-summary')")).toBe(false);
  expect(await evaluate("document.querySelector('#capture-review-altText').closest('details').open")).toBe(false);
  expect(await evaluate("document.body.textContent.includes('Include source link')")).toBe(false);
  expect(await evaluate("document.body.textContent.includes('Captured page: Your projects')")).toBe(true);
  await click(kind==='document'?'Save Document':'Save Demo');await wait('Create this new Draft?');
  expect(await evaluate("document.querySelector('[role=dialog]').textContent")).toContain(title);
  expect(await evaluate("document.body.textContent.includes('Source links included')")).toBe(false);
  await browser('screenshot',`${evidence}/untitled-${kind}-${width}.png`);
  await click('Create draft');
  expect(await evaluate('fixture.finish')).toEqual({title,summary:'',actions:[{
   actionId:'01K6M000000000000000000006',instruction:'Select Website redesign',altText:'Select Website redesign',
   ...(kind==='document'?{includeSourceLink:false}:{}),
  }]});
 }
},30000);
nativeTest('exact Check confirms pending candidate without automatic selection; Keep original retains description',async()=>{
 await reset();await describeScreenshot('Keep this original description');await arm();await evaluate('fixture.pending()');await wait('Check retake outcome');
 expect(await evaluate("fixture.log.filter(m=>m.action==='captureCheck').length")).toBe(0);expect(await evaluate("[...document.querySelectorAll('button')].some(b=>(b.getAttribute('aria-label')||b.textContent)==='Cancel retake')")).toBe(false);
 await browser('screenshot',`${evidence}/pending-320.png`);await click('Check retake outcome');await readyChoice();expect(await evaluate('fixture.choices.length')).toBe(0);
 await click('Keep original');await wait('Screenshot description');expect(await evaluate("document.getElementById('capture-review-altText').value")).toBe('Keep this original description');expect(await evaluate('fixture.state.retake.review.actions[0].actionId')).toBe('01K6M000000000000000000006');
},30000);
nativeTest('restored session exposes no Start; mismatched candidate geometry cannot Use',async()=>{
 await reset('restart');await click('Retake Step');await wait('Retake needs the original tab');expect(await evaluate("[...document.querySelectorAll('button')].some(b=>(b.getAttribute('aria-label')||b.textContent)==='Start retake')")).toBe(false);await browser('screenshot',`${evidence}/restart-320.png`);await click('Back to review');
 await reset('mismatch');await arm();await evaluate('fixture.confirm()');await wait('Screenshot preview unavailable. Retry before choosing.');expect(await evaluate("[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Use retake').disabled")).toBe(true);expect(await evaluate('fixture.choices.length')).toBe(0);await browser('screenshot',`${evidence}/geometry-failure-320.png`);
},30000);
nativeTest('late credential denial removes actual Review private pixels and metadata',async()=>{
 await reset('held');await arm();await evaluate('fixture.confirm()');await readyChoice();await click('Use retake');await browser('wait','--fn','!!fixture.deny');await evaluate('fixture.deny()');await wait('Access to the original capture could not be confirmed.');
 expect(await evaluate("document.querySelectorAll('.capture-preview,.capture-retake-comparison').length")).toBe(0);expect(await evaluate('document.body.textContent')).not.toContain('Your projects');expect(await evaluate('fixture.choices.length')).toBe(0);await browser('screenshot',`${evidence}/access-denied-320.png`);
},30000);

nativeTest('restored arm can Cancel without recording authority, and actual incompatible image bytes cannot Use',async()=>{
 await evaluate("fixture.reset('restartArmed')");await wait('Cancel retake');await click('Cancel retake');await wait('Screenshot description');expect(await evaluate('fixture.state.retake.pending')).toBeNull();expect(await evaluate("fixture.log.some(m=>m.action==='captureArmRetake'||m.action==='captureResume')")).toBe(false);
 await reset('imageMismatch');await arm();await evaluate('fixture.confirm()');await wait('This screenshot couldn’t be verified. Try loading it again.');expect(await evaluate("[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Use retake').disabled")).toBe(true);expect(await evaluate('fixture.choices.length')).toBe(0);
},30000);

nativeTest('actual CaptureControls reopens an unresolved candidate after restored paused state',async()=>{
 await evaluate("fixture.reset('controlsPaused')");await readyChoice();expect(await evaluate('document.body.textContent')).toContain('Choose your screenshot');expect(await evaluate('fixture.choices.length')).toBe(0);await click('Keep original');await wait('Screenshot description');expect(await evaluate('fixture.choices.length')).toBe(1);expect(await evaluate('fixture.state.retake.review.actions[0].actionId')).toBe('01K6M000000000000000000006');
},30000);

nativeTest('valid higher-resolution source metadata permits actual fit-inside thumbnail comparison',async()=>{
 await reset('dpr');await arm();await evaluate('fixture.confirm()');await readyChoice();expect(await evaluate("[...document.querySelectorAll('.capture-retake-comparison img')].map(x=>[x.naturalWidth,x.naturalHeight])")).toEqual([[100,80],[100,80]]);await click('Keep original');await wait('Screenshot description');expect(await evaluate('fixture.choices.length')).toBe(1);
},30000);

// Restored UI must not invite recording/review mutations while Finish is in flight.
nativeTest('capture controls expose only actions relevant to the restored state',async()=>{
 for(const [mode,present,absent] of [
  ['controls-paused',['Resume capture','Finish & review','Discard capture'],['Pause capture']],
  ['controls-finalizing',[],['Pause capture','Resume capture','Finish & review','Discard capture']],
  ['controls-interrupted',['Check capture status','Discard capture'],['Pause capture','Resume capture','Finish & review']],
  ['controls-reviewing',['Save Document','Back to capture'],['Pause capture','Resume capture','Discard capture']],
 ] as const){
  await evaluate(`fixture.reset('${mode}')`);
  await browser('wait','--fn',"fixture.log.some(m=>m.action==='captureState')");
  if(mode==='controls-finalizing')await wait('Saving your draft');
  for(const name of present)await wait(name);
  const names=await evaluate("[...document.querySelectorAll('button')].map(b=>b.getAttribute('aria-label')||b.textContent)");
  for(const name of present)expect(names).toContain(name);
  for(const name of absent)expect(names).not.toContain(name);
 }
},30000);

// The old Pause/Resume trigger disappears after a successful state transition.
nativeTest('foreground Pause and Resume leave keyboard focus on the updated capture heading',async()=>{
 for(const width of [380,420]){
  await browser('set','viewport',String(width),'760');
  await evaluate("fixture.reset('controls-recording')");
  await wait('Pause capture');await click('Pause capture');
  await browser('wait','--fn',"document.activeElement?.tagName==='H1' && document.activeElement.textContent==='Capture paused'");
  expect(await evaluate('document.activeElement.textContent')).toBe('Capture paused');
  await click('Resume capture');
  await browser('wait','--fn',"document.activeElement?.tagName==='H1' && document.activeElement.textContent==='Recording this tab'");
  expect(await evaluate('document.activeElement.textContent')).toBe('Recording this tab');
 }
},30000);

nativeTest('leaving Review offers Resume for the original capture',async()=>{
 await evaluate("fixture.reset('controls-reviewing')");
 await wait('Back to capture');await click('Back to capture');
 expect(await evaluate("!!document.querySelector('button[aria-label=\"Resume capture\"]:enabled')")).toBe(true);
 expect(await evaluate("fixture.log.some(m=>m.action==='captureResume')")).toBe(false);
 await click('Resume capture');await wait('Recording this tab');
 expect(await evaluate("fixture.log.filter(m=>m.action==='captureResume').length")).toBe(1);
},30000);

nativeTest('review selection shows loading instead of an error for another screenshot',async()=>{
 await reset('preview-switch');await evaluate('fixture.preparePreviewSwitch()');
 await browser('wait','--fn',"(document.querySelector('.capture-preview')?.naturalWidth ?? 0)>0 && document.querySelectorAll('.capture-order-choice').length===2");
 const switching=await evaluate('fixture.selectPreview(1)');
 expect(switching).toContain('Loading screenshot preview…');
 expect(switching).not.toContain('unavailable');
 await browser('wait','--fn','!!fixture.failPreview');await evaluate('fixture.failPreview()');
 await wait('The second screenshot could not be loaded.');
 const returning=await evaluate('fixture.selectPreview(0)');
 expect(returning).not.toContain('The second screenshot could not be loaded.');
 await browser('wait','--fn',"(document.querySelector('.capture-preview')?.naturalWidth ?? 0)>0");
},30000);

nativeTest('restored paused captures show recovery choices when recording cannot resume',async()=>{
 await evaluate("fixture.reset('controls-paused');fixture.restoreCapture('paused',1,false)");
 await wait('Capture paused');
 expect(await evaluate("document.body.textContent")).toContain('Review and save the confirmed actions.');
 expect(await evaluate("!!document.querySelector('button[aria-label=\"Resume capture\"]')")).toBe(false);
 expect(await evaluate("!!document.querySelector('button[aria-label=\"Finish & review\"]:enabled')")).toBe(true);
 await evaluate("fixture.restoreCapture('paused',0,false)");
 await wait('Capture paused');
 expect(await evaluate("document.body.textContent")).toContain('Discard this capture to start a new one.');
 expect(await evaluate("!!document.querySelector('button[aria-label=\"Finish & review\"]')")).toBe(false);
 expect(await evaluate("!!document.querySelector('button[aria-label=\"Discard capture\"]:enabled')")).toBe(true);
},30000);

nativeTest('interruption without a pending action offers a status check',async()=>{
 await evaluate("fixture.reset('controls-interrupted');fixture.state.error='The capture tab lost access.';fixture.restoreCapture('interrupted',1,true)");
 await wait('Check capture status');
 const copy=await evaluate('document.body.textContent');
 expect(copy).toContain('Check the capture status to continue.');
 expect(copy).not.toContain('Check the pending action.');
 expect(await evaluate("document.querySelector('[role=alert]').parentElement.querySelector('button').getAttribute('aria-label')")).toBe('Check capture status');
},30000);

nativeTest('a skipped screenshot keeps recording controls and confirmed progress visible',async()=>{
 await evaluate("fixture.reset('controls-recording');fixture.state.notice='A screenshot was skipped when the page changed.';fixture.restoreCapture('recording',2,true)");
 await wait('A screenshot was skipped');
 expect(await evaluate("document.querySelector('.capture-counts[role=status]').textContent")).toContain('2 confirmed actions');
 expect(await evaluate("!!document.querySelector('button[aria-label=\"Pause capture\"]:enabled')")).toBe(true);
 expect(await evaluate("!!document.querySelector('button[aria-label=\"Check capture status\"]')")).toBe(false);
},30000);

nativeTest('a clean tab switch offers explicit continuation of the same capture',async()=>{
 await evaluate("fixture.reset('controls-interrupted');fixture.state.canContinueOnTab=true;fixture.restoreCapture('interrupted',2,false)");
 await wait('Continue on this tab');
 expect(await evaluate("!!document.querySelector('button[aria-label=\"Check capture status\"]')")).toBe(false);
 await click('Continue on this tab');await wait('Recording this tab');
 expect(await evaluate("fixture.log.find(message=>message.action==='captureContinueOnTab').captureSessionId")).toBe('01K6M000000000000000000005');
 expect(await evaluate("document.querySelector('.capture-counts').textContent")).toContain('2 confirmed actions');
},30000);

nativeTest('existing capture Finish accepts the same checked gap in different key order',async()=>{
 for(const [kind,items] of [['demo','Screen'],['document','Step']] as const){
  await evaluate(`fixture.reset('controls-reviewing');fixture.openExistingReview('${kind}')`);
  await wait('Destination checked');
  await describeScreenshot('Describe the captured view.');
  await click(`Add 1 ${items}`);
  const confirmation=await evaluate("document.querySelector('[role=dialog]').textContent");
  expect(confirmation.includes('Finish action can end playback before the new Screens')).toBe(kind==='demo');
  if(kind==='demo') for(const width of [380,320]){
   await browser('set','viewport',String(width),'760');
   await browser('wait','--fn',`document.querySelector('[role=dialog]').getBoundingClientRect().right <= ${width}+1`);
   await browser('screenshot',`${evidence}/existing-demo-finish-${width}.png`);
  }
  await click(`Add 1 reviewed ${items}`);
  const messages=await evaluate("fixture.log.filter(m=>m.action==='captureFinish')");
  expect(messages).toHaveLength(1);
  expect(messages[0].actions[0].altText).toBe('Describe the captured view.');
  expect(messages[0].destination).toEqual(await evaluate('fixture.destinationReview.destination'));
  await wait('Capture saved');
  const previewButton="document.querySelector('button[aria-label=\"Preview saved Demo\"]')";
  expect(await evaluate(`!!${previewButton}`)).toBe(kind==='demo');
  if(kind==='demo') {
   for(const width of [380,320]){
    await browser('set','viewport',String(width),'760');
    await browser('wait','--fn',`${previewButton}.getBoundingClientRect().right <= ${width}`);
    await browser('screenshot',`${evidence}/existing-demo-saved-${width}.png`);
   }
   await evaluate('window.open=(...args)=>{fixture.previewLink=args;};null');
   await click('Preview saved Demo');
   const [href,target,features]=await evaluate('fixture.previewLink');
   const preview=new URL(href);
   expect(preview.origin).toBe('http://localhost:4301');
   expect(preview.pathname).toBe('/projects/01K6M000000000000000000004');
   expect(Object.fromEntries(preview.searchParams)).toEqual({view:'demos',contentId:'01K6M00000000000000000000A',contentEdit:'1',demoPreview:'1'});
   expect([target,features]).toEqual(['_blank','noopener,noreferrer']);
  }
 }
},30000);

nativeTest('quick review keeps edited instructions with reordered and restored steps at 320px',async()=>{
 await browser('set','viewport','320','568');
 await reset();await evaluate('fixture.preparePreviewSwitch()');
 await wait('Step 1 of 2');
 await click('Next Step');
 await browser('find','label','Instruction','fill','Verify delivery');
 await click('Move selected action earlier');await wait('Step 1 of 2');
 await click('Exclude');await wait('Step 1 of 1');
 await click('Undo last exclusion');await wait('Step 1 of 2');
 expect(await evaluate("document.getElementById('capture-review-instruction').value")).toBe('Verify delivery');
 await click('Next Step');await click('Previous Step');
 await evaluate("document.querySelector('.capture-review-outline').open=true");
 await browser('wait','--fn',"document.querySelectorAll('.review-thumbnail img').length===2");
 expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
 await browser('screenshot',evidence+'/outline-320.png');
 await evaluate("document.querySelector('.capture-review-outline').open=false");
 await browser('screenshot',evidence+'/review-320.png');
 await click('Save Document');await click('Create draft');
 expect(await evaluate('fixture.finish.actions.map(a=>a.instruction)')).toEqual(['Verify delivery','Select Website redesign']);
},30000);

nativeTest('narrow annotation review validates labels and saves the applied mark',async()=>{
 await browser('set','viewport','320','568');
 await reset();
 await browser('wait','--fn','!!document.querySelector(\'button[aria-label="Annotate screenshot"]:enabled\')');
 await click('Annotate screenshot');
 await click('Box');await click('Add Box');await click('Apply marks to review');
 await wait('Enter a label between');
 expect(await evaluate("document.activeElement.id")).toBe('capture-annotation-label');
 await browser('find','label','Box label','fill','Delivery reports');
 await browser('screenshot',evidence+'/annotation-320.png');
 expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
 await click('Apply marks to review');await click('Save Document');await click('Create draft');
 expect(await evaluate('fixture.finish.actions[0].annotations.map(mark=>[mark.type,mark.label])')).toEqual([['box','Delivery reports']]);
},30000);

nativeTest('review preserves focus at boundaries and guards unsaved changes on Back',async()=>{
 await browser('set','viewport','320','568');
 await reset();await evaluate('fixture.preparePreviewSwitch()');await wait('Step 1 of 2');
 await click('Next Step');
 await browser('wait','--fn',"document.activeElement.matches('.capture-review-outline summary')");
 await click('Previous Step');await click('Exclude');await click('Exclude');
 await browser('wait','--fn',"document.activeElement.getAttribute('aria-label')==='Undo last exclusion'");
 await click('Undo last exclusion');
 await browser('find','label','Instruction','fill','Retain my review edits');
 await click('Back to capture');await wait('Leave review?');
 await click('Keep editing');
 expect(await evaluate("document.getElementById('capture-review-instruction').value")).toBe('Retain my review edits');
 await evaluate("fixture.reset('controls-reviewing')");await wait('Back to capture');
 await browser('find','label','Instruction','fill','Discard this edit');
 await click('Back to capture');await click('Leave review');await wait('Resume capture');
 expect(await evaluate("fixture.log.some(m=>['captureFinish','captureDiscard'].includes(m.action))")).toBe(false);
},30000);

nativeTest('review closes when the same capture resumes on another surface',async()=>{
 await evaluate("fixture.reset('controls-reviewing')");await wait('Back to capture');
 await evaluate("fixture.state.status='recording';window.dispatchEvent(new Event('focus'))");
 await wait('Pause capture');
 expect(await evaluate("document.body.textContent.includes('Save Document')")).toBe(false);
},30000);

nativeTest('paused one-shot retake resumes explicitly and offers only one recovery check after an interruption',async()=>{
 await browser('set','viewport','320','568');
 await reset('controls-reviewing');
 await arm();
 await evaluate("fixture.state.status='paused';window.dispatchEvent(new Event('focus'))");
 await wait('Resume retake');
 expect(await evaluate("document.body.textContent")).not.toContain('Ready for one retake click');
 await click('Resume retake');
 await wait('Ready for one retake click');
 expect(await evaluate("fixture.log.find(m=>m.action==='captureResume').retakeOperationId")).toBe(await evaluate('fixture.state.retake.pending.operationId'));
 await evaluate("fixture.pending();fixture.state.retakeUploading=true;window.dispatchEvent(new Event('focus'))");
 await wait('Saving retake');
 expect(await evaluate(`!!document.querySelector('[aria-label="Discard capture"],[aria-label="Check retake outcome"]')`)).toBe(false);
 await evaluate("fixture.state.retakeUploading=false;window.dispatchEvent(new Event('focus'))");
 await wait('Check retake outcome');
 expect(await evaluate(`!!document.querySelector('[aria-label="Check capture status"]')`)).toBe(false);
 await click('Discard capture');await wait('Discard this capture?');
 await click('Keep capture');await wait('Check retake outcome');
 expect(await evaluate("fixture.log.some(m=>m.action==='captureDiscard')")).toBe(false);
 await browser('wait','--fn','!document.querySelector("[role=dialog]")');
 await click('Discard capture');
 await wait('Discard this capture?');
 await browser('click','[role=dialog] button[aria-label="Discard capture"]');
 await browser('wait','--fn','fixture.state===null');
 expect(await evaluate("fixture.log.filter(m=>m.action==='captureDiscard').length")).toBe(1);
},30000);

nativeTest('failed comparison metadata reload restores edited instructions without resubmitting the retake',async()=>{
 await reset('controls-reviewing');
 await browser('find','label','Instruction','fill','Keep this instruction');
 await arm();
 await evaluate("fixture.failMetadata=true;fixture.confirm();window.dispatchEvent(new Event('focus'))");
 await wait('Reload review');
 expect(await evaluate(`!!document.querySelector('[aria-label="Discard capture"]:enabled')`)).toBe(true);
 await click('Reload review');await readyChoice();
 await click('Keep original');await wait('Retake Step');
 expect(await evaluate("document.getElementById('capture-review-instruction').value")).toBe('Keep this instruction');
 expect(await evaluate("fixture.log.filter(m=>m.action==='captureArmRetake').length")).toBe(1);
},30000);


nativeTest('signed-out retake keeps the original destination private and allows confirmed discard after upload',async()=>{
 await reset('controls-reviewing');
 await arm();
 await evaluate("fixture.mode='controlsSignedOut';fixture.state.retakeUploading=true;fixture.pending();window.dispatchEvent(new Event('focus'))");
 await wait('Sign in to the original instance to recover this capture');
 expect(await evaluate(`!!document.querySelector('[aria-label="Discard capture"]')`)).toBe(false);
 await wait('One action awaiting confirmation.');
 expect(await evaluate(`!!document.querySelector('[aria-label="Discard capture"]')`)).toBe(false);
 await evaluate("fixture.state.retakeUploading=false;window.dispatchEvent(new Event('focus'))");
 await wait('Discard capture');
 expect(await evaluate(`!!document.querySelector('[aria-label="Resume retake"],[aria-label="Cancel retake"],[aria-label="Check capture status"]')`)).toBe(false);
 await click('Discard capture');await wait('Discard this capture?');
 expect(await evaluate("document.querySelector('[role=dialog]').textContent")).not.toContain('Website redesign');
 await wait('One unconfirmed action will be discarded.');
 await click('Keep capture');
 expect(await evaluate("fixture.log.some(m=>m.action==='captureDiscard')")).toBe(false);
 await browser('wait','--fn','!document.querySelector("[role=dialog]")');
 await click('Discard capture');
 await wait('Discard this capture?');
 await browser('click','[role=dialog] button[aria-label="Discard capture"]');
 await browser('wait','--fn','fixture.state===null');
 expect(await evaluate("fixture.log.filter(m=>m.action==='captureDiscard').map(m=>m.captureSessionId)")).toEqual(['01K6M000000000000000000005']);
},30000);
