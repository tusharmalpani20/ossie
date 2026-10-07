import { expect, test } from 'bun:test';
import { CaptureController } from '../src/capture-controller';
import { CaptureStorage, type CaptureStorageAdapter } from '../src/capture-storage';
import type { CaptureRecord, CaptureScope } from '../src/capture-types';
import type { CaptureTransport } from '../src/capture-transport';
const id = (n: number) => '01M42KX1QWGDZ4426A3X' + String(n).padStart(6,'0');
const operationId = '3b749df4-2b8a-45b1-89e4-a11f9ce4e612';
function scope(kind: 'document' | 'demo'): CaptureScope {
 const common = { type: 'existing' as const,contentId: id(6),expectedGeneration: 2,expectedRevision: 17 };
 return {instanceId:id(1),origin:'http://localhost:4000',actorId:id(2),organizationId:id(3),projectId:id(4),kind,
  instanceLabel:'Local',organizationName:'FactBook',projectName:'Wikipedia guides',destination:kind==='document'
   ? {...common,kind,placement:{sectionId:id(7),previousBlockId:id(8),nextBlockId:id(9)}}
   : {...common,kind,placement:{chapterId:id(7),previousScreenId:id(8),nextScreenId:id(9)}}};
}
function fixture(kind: 'document' | 'demo') {
 let data: Record<string,unknown> = {},writes = 0;
 const adapter: CaptureStorageAdapter = {get:async()=>structuredClone(data),set:async input=>{data={...data,...structuredClone(input)};writes++;},
  remove:async key=>{delete data[key];}};
 const storage = new CaptureStorage(adapter),binding = {tabId:7,windowId:9,documentId:'synthetic',nonce:'unused'};
 const tabs: string[] = [],calls: {path:string;body:unknown}[] = [];
 const browser = {currentTab:async()=>{tabs.push('tab');return{id:7,windowId:9,url:'https://example.test/',title:'Example'};},
  bindCapturePage:async()=>{tabs.push('bind');return{binding,snapshot:{href:'https://example.test/',title:'Example',viewport:{width:800,height:600},scroll:{x:0,y:0}}};},
  setCapturePageEnabled:async()=>{tabs.push('enabled');},capturePagePixels:async()=>{throw new Error('No screenshot authorized');}};
 const transport = {json:async(_scope:CaptureScope,path:string,body?:unknown)=>{calls.push({path,body});return{captureSession:null};}} as unknown as CaptureTransport;
 const controller = new CaptureController(storage,transport,async()=>scope(kind),browser);
 return {storage,controller,calls,tabs,writes:()=>writes};
}

test('Start without an explicit target refuses an unexpected existing scope before tab access or device writes', async()=>{
 for(const kind of ['document','demo'] as const){
  const f=fixture(kind);await expect(f.controller.start(kind)).rejects.toThrow();
  expect(f.tabs).toEqual([]);expect(f.calls).toEqual([]);expect(f.writes()).toBe(0);expect(await f.storage.read()).toBeNull();
 }
});

test('exact create-operation absence cannot replay an existing frozen destination as a new capture',async()=>{
 for(const kind of ['document','demo'] as const){
  const f=fixture(kind),value:CaptureRecord={version:1,scope:scope(kind),createOperationId:operationId,serverReceipt:null,
   localState:'paused',pendingAction:null,finish:null,saved:null,error:null};
  await f.storage.save(value,null);await expect(f.controller.check()).rejects.toThrow();
  expect(f.calls).toEqual([{path:`/api/extension/projects/${id(4)}/capture-operations/${operationId}`,body:undefined}]);
  expect(f.tabs).toEqual([]);const current=await f.storage.read();expect(current?.scope).toEqual(value.scope);
  expect(current?.createOperationId).toBe(operationId);expect(current?.serverReceipt).toBeNull();expect(current?.finish).toBeNull();
 }
});
