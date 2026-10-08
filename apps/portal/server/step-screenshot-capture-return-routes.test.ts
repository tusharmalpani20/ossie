import { expect, test } from 'bun:test';
import { stepScreenshotCaptureReturnRoutes, type StepScreenshotCaptureReturnService } from './step-screenshot-capture-return-routes';
import type { Session } from './core';
const contentId='01K6M000000000000000000001',stepId='01K6M000000000000000000002',projectId='01K6M000000000000000000003';
const captureOperationId='aab876ae-e374-4c0c-9459-59e9c301b84d';
const auth:Session={id:stepId,user_id:contentId,active_organization_id:null,name:'Author',email:'author@example.test'};
const path=`http://localhost/api/contents/${contentId}/steps/${stepId}/screenshot-capture-attachment`;
const query=`generation=1&projectId=${projectId}&captureOperationId=${captureOperationId}`;
const destination={attachmentAssetId:stepId,captureOperationId};
const request=(params=query,signal?:AbortSignal)=>new Request(`${path}?${params}`,{signal});
test('cookie return mapping admits exact original scope and emits only a private no-store destination',async()=>{
  const calls:unknown[]=[];
  const service:StepScreenshotCaptureReturnService={moveRequest:async(actor,id,work)=>{calls.push([actor,id]);return work();},
    prepareStepScreenshotCaptureAttachment:async(actor,project,content,generation,step,operation,signal)=>{
      calls.push([actor,project,content,generation,step,operation,signal.aborted]);return destination;
    }};
  const result=await stepScreenshotCaptureReturnRoutes(request(),auth,service);
  expect(await result?.json()).toEqual(destination);expect(result?.headers.get('cache-control')).toBe('no-store');
  expect(result?.headers.get('referrer-policy')).toBe('no-referrer');expect(result?.headers.get('x-content-type-options')).toBe('nosniff');
  expect(calls).toEqual([[auth,contentId],[auth,projectId,contentId,1,stepId,captureOperationId,false]]);
});
test('invalid method, actor or extra/duplicate/unbounded scope rejects before any receipt reader',async()=>{
  let calls=0;
  const service={moveRequest:async()=>{calls++;throw Error('Unexpected reader');}} as Partial<StepScreenshotCaptureReturnService>;
  await expect(stepScreenshotCaptureReturnRoutes(request(),null,service)).rejects.toMatchObject({status:401});
  await expect(stepScreenshotCaptureReturnRoutes(new Request(path,{method:'POST'}),auth,service)).rejects.toMatchObject({status:405});
  for(const params of [query+'&captureOperationId='+captureOperationId,query+'&attachmentAssetId='+stepId,
    query.replace('generation=1','generation=01'),query.replace('generation=1','generation=1000000001'),
    query.replace(captureOperationId,'invalid'),query.replace('&captureOperationId='+captureOperationId,'')])
    await expect(stepScreenshotCaptureReturnRoutes(request(params),auth,service)).rejects.toMatchObject({status:422});
  await expect(stepScreenshotCaptureReturnRoutes(request(query.replace(projectId,'invalid')),auth,service)).rejects.toMatchObject({status:404});
  expect(calls).toBe(0);
  await expect(stepScreenshotCaptureReturnRoutes(request(),auth,service)).rejects.toMatchObject({status:503});
});
test('abort before admission or after receipt read withholds the mapping',async()=>{
  const before=new AbortController();before.abort();
  await expect(stepScreenshotCaptureReturnRoutes(request(query,before.signal),auth)).rejects.toMatchObject({status:408});
  const after=new AbortController();
  const service:StepScreenshotCaptureReturnService={moveRequest:async(_auth,_id,work)=>work(),
    prepareStepScreenshotCaptureAttachment:async()=>{after.abort();return destination;}};
  await expect(stepScreenshotCaptureReturnRoutes(request(query,after.signal),auth,service)).rejects.toMatchObject({status:408});
  expect(await stepScreenshotCaptureReturnRoutes(new Request('http://localhost/other'),auth,service)).toBeNull();
});
