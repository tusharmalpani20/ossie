import { expect, test } from 'bun:test';
import type { CaptureSnapshot } from '../src/capture-ui-types';
import type { ConnectionState } from '../src/extension-types';
import type { CaptureFinishDestinationReview, CaptureDestination } from '@ossie/shared';
import { checkedCaptureFinishReview } from '../src/capture-review-guards';
const id=(n:number)=>String(n).padStart(26,'0');
function fixture(kind:'document'|'demo'='document',empty=false){
 const destination:Extract<CaptureDestination,{type:'existing'}>=kind==='document'
  ?{type:'existing',kind,contentId:id(10),expectedGeneration:2,expectedRevision:7,placement:{sectionId:id(11),previousBlockId:empty?null:id(12),nextBlockId:empty?null:id(13)}}
  :{type:'existing',kind,contentId:id(10),expectedGeneration:2,expectedRevision:7,placement:{chapterId:id(11),previousScreenId:empty?null:id(12),nextScreenId:empty?null:id(13)}};
 const connection:ConnectionState={instance:{id:id(4),origin:'https://fixture.example',label:'Local',protocolMajor:1,capture:true},
  user:{id:id(1),name:'Author',email:'test@example.test'},sessionExpiresAt:'2099-01-01T00:00:00Z',organization:null,project:null,
  pendingSignIn:false,exchangeUnknown:false,signoutUnknown:false};
 const capture:CaptureSnapshot={scope:{instanceId:id(4),origin:'https://fixture.example',actorId:id(1),organizationId:id(2),projectId:id(3),
  kind,instanceLabel:'Local',organizationName:'Original Organization',projectName:'Original Project',destination},
  session:{id:id(5),state:'paused',revision:4,confirmedCount:2,contentId:null},status:'reviewing',pending:false,finishUnknown:false,
  error:null,shortcut:null,saved:null};
 const receipt:CaptureFinishDestinationReview={captureSessionId:id(5),captureRevision:4,confirmedCount:2,destination:{...destination,expectedGeneration:3,expectedRevision:9},
  review:{content:{id:id(10),projectId:id(3),kind,title:' Current saved Draft ',generation:3,revision:9},gap:{kind,parent:{id:id(11),title:' Review sources ',position:1},position:empty?1:2,
   previous:empty?null:{id:id(12),type:kind==='document'?'step':'screen',title:'Open sources',position:1,ordinal:1},
   next:empty?null:{id:id(13),type:kind==='document'?'step':'screen',title:'Compare sources',position:2,ordinal:2}}}};
 return {connection,capture,receipt};
}

test('Finish accepts refreshed original fences even after selecting another Project, but refuses a changed capture or original gap', () => {
  for (const kind of ['document', 'demo'] as const) {
    const f = fixture(kind);
    f.connection.organization = { id: id(30), name: 'Another Organization', slug: 'another', role: 'member', internalTheme: 'default' };
    f.connection.project = { id: id(31), name: 'Another Project', slug: 'another', organizationId: id(30), role: 'member' };
    expect(checkedCaptureFinishReview(f.receipt, f.connection, f.capture)).toEqual(f.receipt);
    for (const patch of [{ pending: true }, { finishUnknown: true }, { status: 'finalizing' },
      { session: { ...f.capture.session!, revision: 5 } }, { session: { ...f.capture.session!, confirmedCount: 3 } }]) {
      expect(checkedCaptureFinishReview(f.receipt, f.connection, { ...f.capture, ...patch } as CaptureSnapshot)).toBeNull();
    }
    const moved = structuredClone(f.receipt);
    if (moved.destination.kind === 'document') moved.destination.placement.previousBlockId = id(32);
    else moved.destination.placement.previousScreenId = id(32);
    expect(checkedCaptureFinishReview(moved, f.connection, f.capture)).toBeNull();
    const copied = checkedCaptureFinishReview(f.receipt, f.connection, f.capture)!;
    copied.review.gap.parent.title = 'Changed by caller';
    expect(f.receipt.review.gap.parent.title).toBe(' Review sources ');
  }
});
test('a checked Finish cannot outlive original actor, instance, origin or sign-in expiry', () => {
  const f = fixture();
  for (const patch of [{ user: null }, { user: { ...f.connection.user!, id: id(30) } },
    { instance: { ...f.connection.instance!, origin: 'https://other.example' } },
    { instance: { ...f.connection.instance!, id: id(30) } }, { sessionExpiresAt: '2020-01-01T00:00:00Z' },
    { signoutUnknown: true }, { pendingSignIn: true }, { exchangeUnknown: true }]) {
    expect(checkedCaptureFinishReview(f.receipt, { ...f.connection, ...patch }, f.capture)).toBeNull();
  }
});
