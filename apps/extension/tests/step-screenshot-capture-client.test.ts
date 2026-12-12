import { expect, test } from 'bun:test';
import { StepScreenshotCaptureClient, validateStepScreenshotCaptureView } from '../src/step-screenshot-capture-client';
import type { ConnectionState } from '../src/extension-types';
const id='01K6M000000000000000000001',op='8465ef57-1081-4244-b68b-94e5982248ef';
const connection:ConnectionState={instance:{id,origin:'https://ossie.example',label:'Ossie',protocolMajor:1,capture:true},user:{id,name:'Ada',email:'ada@example.test'},organization:{id,name:'Research',slug:'research',role:'admin',internalTheme:'ossie-pop'},project:{id,name:'Fact Book',slug:'fact',role:'owner',organizationId:id},sessionExpiresAt:new Date(Date.now()+600000).toISOString(),pendingSignIn:false,exchangeUnknown:false,signoutUnknown:false};
const target={contentId:id,generation:1,stepId:id,baselineDigest:'a'.repeat(64),causalSequence:'0'};
const prepared={phase:'prepared',operationId:op,target};
const receipt={instanceId:id,origin:connection.instance!.origin,organizationId:id,projectId:id,operationId:op,target,assetId:id,duplicate:false,createdAt:'2026-10-09T00:00:00.000Z'};
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>resolve=r);return {promise,resolve};}
test('strict view copies checked metadata and rejects pixels, phase confusion and descriptor tricks',()=>{
 const value=validateStepScreenshotCaptureView(prepared,connection)!;expect(value).toEqual(prepared);value.target!.generation=2;expect(target.generation).toBe(1);
 for(const raw of [{...prepared,pngDataUrl:'private'}, {...prepared,phase:'confirmed'}, {phase:'empty',operationId:op}, {...prepared,operation:receipt}, {phase:'confirmed',operationId:op,target,operation:{...receipt,projectId:'01K6M000000000000000000002'}}])expect(validateStepScreenshotCaptureView(raw,connection)).toBeNull();
 let reads=0;expect(validateStepScreenshotCaptureView({get phase(){reads++;return 'empty';}},connection)).toBeNull();expect(reads).toBe(0);
 expect(validateStepScreenshotCaptureView({phase:'confirmed',operationId:op,target,operation:receipt},connection)?.operation).toEqual(receipt);
});
test('state and preparation never acquire; Retry requires explicit checked absence, Return requires confirmation',async()=>{
 const calls:string[]=[];const client=new StepScreenshotCaptureClient(connection,()=>{},async action=>{calls.push(action);return action==='captureStepScreenshotCheck'?{...prepared,phase:'retry-ready'}:action==='captureStepScreenshotTake'?{...prepared,phase:'pending'}:prepared;});
 await client.run('state');await client.run('prepare');await client.run('retry');expect(calls).toEqual(['captureStepScreenshotState','captureStepScreenshotPrepare']);
 await client.run('take');await client.run('retry');expect(calls.at(-1)).toBe('captureStepScreenshotTake');await client.run('check');await client.run('retry');expect(calls.at(-1)).toBe('captureStepScreenshotRetry');
 await client.run('return');expect(calls).not.toContain('captureStepScreenshotReturn');
});
test('retired scope, expired session and ignored deadline never accept late replies',async()=>{
 const held=deferred<unknown>();const client=new StepScreenshotCaptureClient(connection,()=>{},()=>held.promise);const pending=client.run('prepare');client.dispose();held.resolve(prepared);await pending;expect(client.view.capture).toBeNull();
 let expiredDispatches=0;
 const expired=new StepScreenshotCaptureClient({...connection,sessionExpiresAt:'2000-01-01T00:00:00.000Z'},()=>{},async()=>{expiredDispatches++;throw Error('must not dispatch');});
 await expired.run('prepare');expect(expired.view.capture).toBeNull();expect(expiredDispatches).toBe(0);
 let expire!:()=>void;const late=deferred<unknown>();const timed=new StepScreenshotCaptureClient(connection,()=>{},()=>late.promise,callback=>{expire=callback;return ()=>{};});const request=timed.run('prepare');expire();await request;late.resolve(prepared);await Promise.resolve();expect(timed.view.capture).toBeNull();expect(timed.view.error).not.toBe('');
});
test('failed Take reads recovery only; failed Return retains confirmation without acquisition',async()=>{
 const calls:string[]=[];let phase='prepared';const client=new StepScreenshotCaptureClient(connection,()=>{},async action=>{calls.push(action);if(action==='captureStepScreenshotTake'){phase='pending';throw Error('secret token');}if(action==='captureStepScreenshotReturn')throw Error('private');return phase==='confirmed'?{...prepared,phase,operation:receipt}:{...prepared,phase};});
 await client.run('state');await client.run('take');expect(client.view.capture?.phase).toBe('pending');expect(calls).toEqual(['captureStepScreenshotState','captureStepScreenshotTake','captureStepScreenshotState']);expect(client.view.error).not.toContain('secret');phase='confirmed';await client.run('state');await client.run('return');expect(client.view.capture?.phase).toBe('confirmed');expect(calls.filter(a=>a==='captureStepScreenshotTake')).toHaveLength(1);
});

test('wrong operation cannot replace current recovery; failed Check retires previous Retry permission',async()=>{
 let raw:unknown=prepared;const client=new StepScreenshotCaptureClient(connection,()=>{},async()=>raw);await client.run('state');
 raw={...prepared,operationId:'a465ef57-1081-4244-b68b-94e5982248ef',phase:'retry-ready'};await client.run('check');expect(client.view.capture?.operationId).toBe(op);expect(client.view.error).not.toBe('');
 raw={...prepared,phase:'retry-ready'};await client.run('check');expect(client.view.capture?.phase).toBe('retry-ready');raw={phase:'empty'};await client.run('check');expect(client.view.capture?.phase).toBe('pending');
 await client.run('state');expect(client.view.capture?.phase).toBe('empty');
});
test('synchronous retirement during notification prevents dispatch, and owned connection/output copies do not change scope',async()=>{
 const copy=structuredClone(connection);let calls=0;let client!:StepScreenshotCaptureClient;client=new StepScreenshotCaptureClient(copy,()=>client.dispose(),async()=>{calls++;return prepared;});await client.run('prepare');expect(calls).toBe(0);
 const checked=new StepScreenshotCaptureClient(copy,()=>{},async()=>prepared);copy.project!.id='01K6M000000000000000000002';await checked.run('state');const view=checked.view;view.capture!.target!.generation=9;expect(checked.view.capture?.target?.generation).toBe(1);
});

test('foreign private recovery masks target without preventing account restoration; explicit state can recover authority',async()=>{
 let deny=true,refreshes=0;const client=new StepScreenshotCaptureClient(connection,()=>{},async()=>{if(deny)throw Object.assign(Error('private target'),{status:403});return prepared;},undefined,()=>refreshes++);
 await client.run('state');expect(client.view.capture).toBeNull();expect(client.scopeUnavailable).toBe(true);expect(refreshes).toBe(1);deny=false;await client.run('state');expect(client.scopeUnavailable).toBe(false);expect(client.view.capture?.phase).toBe('prepared');
});

test('concurrent popup and side panel checks settle without prompting for an attachment', async () => {
  const calls: string[] = [];
  const failures = [409, 408];
  const changes: string[] = [];
  const client = new StepScreenshotCaptureClient(connection, () => changes.push(client.view.error), async action => {
    calls.push(action);
    if (failures.length) throw Object.assign(Error('changing Project'), { status: failures.shift() });
    return { phase: 'empty' };
  });
  await client.run('state');
  expect(calls).toEqual(Array(3).fill('captureStepScreenshotState'));
  expect(changes).toEqual(['', '']);
  expect(client.view.capture?.phase).toBe('empty');
});

test('persistent contention requires another status check and never presumes an empty state', async () => {
  let busy = false;
  let calls = 0;
  const client = new StepScreenshotCaptureClient(connection, () => {}, async () => {
    calls++;
    if (busy) throw Object.assign(Error('busy'), { status: 409 });
    return calls === 1 ? { phase: 'empty' } : { ...prepared, phase: 'retry-ready' };
  });
  await client.run('state');
  busy = true;
  await client.run('state');
  expect(calls).toBe(4);
  expect(client.view.capture).toBeNull();
  expect(client.view.error).toContain('screenshot status');
  busy = false;
  await client.run('state');
  expect(client.view.capture?.phase).toBe('pending');
  expect(client.view.error).toBe('');
});

test('a busy Prepare is never replayed, and disposing a passive check cancels retries', async () => {
  const calls: string[] = [];
  const client = new StepScreenshotCaptureClient(connection, () => {}, async action => {
    calls.push(action);
    throw Object.assign(Error('busy'), {status:409});
  });
  await client.run('prepare');
  expect(calls).toEqual(['captureStepScreenshotPrepare']);
  const check = client.run('state');
  await Bun.sleep(5);
  client.dispose();
  await check;
  expect(calls).toEqual(['captureStepScreenshotPrepare', 'captureStepScreenshotState']);
});
