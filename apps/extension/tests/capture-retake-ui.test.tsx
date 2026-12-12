import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { CaptureRetake } from '../src/CaptureRetake';
import type { CaptureSnapshot, CaptureAction } from '../src/capture-ui-types';
import type { ConnectionState } from '../src/extension-types';
const source='01K5H3ANJ4M26RYWQAS58V9TXA',candidate='01K5H3ANJ4M26RYWQAS58V9TXB';
const scope={instanceId:'instance',origin:'http://localhost:3000',instanceLabel:'Ossie local',actorId:'author',organizationId:'organization',organizationName:'Product team',projectId:'project',projectName:'Website redesign',kind:'document' as const};
const state:CaptureSnapshot={scope,session:{id:'session',state:'paused',revision:2,confirmedCount:2,contentId:null},status:'reviewing',pending:false,finishUnknown:false,canRetake:true,error:null,shortcut:null,saved:null};
const connection={instance:{id:scope.instanceId,origin:scope.origin},user:{id:scope.actorId},sessionExpiresAt:'2099-01-01T00:00:00.000Z'} as ConnectionState;
const action:CaptureAction={id:source,assetId:source,sequence:1,instruction:'Select Website redesign',pageTitle:'Your projects',sourceUrl:null,viewport:{width:1440,height:900},click:{x:.25,y:.4},capturedAt:'2026-10-08T10:12:00.000Z'};
const review={title:'Website redesign',summary:'',actions:[{actionId:source,instruction:'Edited instruction',altText:'Original screenshot'}],excluded:[],selectedActionId:source};
const pending={sourceActionId:source,operationId:'5887d989-fc79-42bb-a915-e0c16704e281'};
function html(capture:CaptureSnapshot,comparison?:{result:{sourceActionId:string;candidateActionId:string;operationId:string;choice:null};source:CaptureAction;candidate:CaptureAction}){
 return renderToStaticMarkup(<CaptureRetake capture={capture} connection={connection} disabled={false} review={review} active={review.actions[0]} comparison={comparison} onDiscard={()=>{}} onState={()=>{}} onError={()=>{}} onBack={()=>{}}/>);
}
describe('Retake review state rendering',()=>{
 test('preflight explains original retention and explicit next trusted click',()=>{
  const value=html(state);expect(value).toContain('Start retake');expect(value).toContain('click the target once');expect(value).toContain('redacted-copy selection');expect(value).not.toContain('aria-label="Use retake"');
 });
 test('armed retake offers Cancel without normal resume or candidate choice',()=>{
  const value=html({...state,status:'recording',retake:{review,pending,results:[]}});
  expect(value).toContain('Ready for one retake click');expect(value).toContain('Cancel retake');expect(value).not.toContain('Start retake');expect(value).not.toContain('aria-label="Use retake"');
 });
 test('paused retake requires explicit resume from the original tab',()=>{
  const paused={...state,status:'paused' as const,retake:{review,pending,results:[]}};
  const value=html(paused);
  expect(value).toContain('Retake paused');
  expect(value).toContain('Resume retake');
  expect(value).not.toContain('Click once');
  const other=html({...paused,activeOriginalTab:false});
  expect(other).toContain('Return to the original tab');
  expect(other).not.toContain('Resume retake');
  expect(other).toContain('Cancel retake');
 });
 test('in-flight retakes have no check or destructive actions',()=>{
  const value=html({...state,status:'paused',pending:true,retakeUploading:true,retake:{review,pending,results:[]}});
  expect(value).toContain('Saving retake');
  expect(value).not.toContain('<button');
 });
 test('retained bytes require exact Check and cannot cancel or select an unconfirmed image',()=>{
  const value=html({...state,status:'interrupted',pending:true,retake:{review,pending,results:[]}});
  expect(value).toContain('Check retake outcome');expect(value).toContain('Discard capture');expect(value).not.toContain('Cancel retake');expect(value).not.toContain('Start retake');expect(value).not.toContain('Keep original');
 });
 test('restart explains lack of original authority and exposes no Start',()=>{
  const value=html({...state,canRetake:false});expect(value).toContain('Retake needs the original tab');expect(value).toContain('Back to review');expect(value).not.toContain('aria-label="Start retake"');
 });
 test('comparison keeps geometry internal and cannot Use before previews load',()=>{
  const result={...pending,candidateActionId:candidate,choice:null};
  const value=html({...state,retake:{review,pending:null,results:[result]}},{result,source:action,candidate:{...action,id:candidate,sequence:2,viewport:{width:1280,height:800},click:{x:.5,y:.2}}});
  expect(value).not.toContain('1440 × 900');expect(value).not.toContain('1280 × 800');expect(value).not.toContain('Click 360, 360');expect(value).not.toContain('Click 640, 160');expect(value).toMatch(/<button(?=[^>]*disabled="")(?=[^>]*aria-label="Use retake")[^>]*>/);expect(value).toContain('Keep original');
 });
});
