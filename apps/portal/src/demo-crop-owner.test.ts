import { expect, test } from 'bun:test';
import type { DemoDraft, DemoScreenshotScreen, DocumentCrop } from '@ossie/shared';
import { DemoCropOwner } from './demo-crop-owner';

function fixture(savedCrop:DocumentCrop|null=null) {
  let actor = 'actor', route='/draft', scope = { contentId:'content', projectId:'project', generation:1, roomIdentity:1 };
  const screen: DemoScreenshotScreen = {id:'screen',title:'Screen',assetId:'asset',altText:'Original',width:800,height:600,fit:'contain',overlays:[],...(savedCrop?{crop:{...savedCrop}}:{})};
  const review = {screen,draft:{kind:'demo',chapters:[]} as unknown as DemoDraft,revision:3,scope:{...scope}};
  const operation = {pending:false,unknown:false,conflict:false}, saves:unknown[][] = [];
  let resolve: ((value: typeof review) => void) | null = null;
  let rejectRead: ((reason:Error)=>void)|null=null;
  let finishSave: ((reason?:Error)=>void)|null=null, deferSave=false;
  const owner = new DemoCropOwner({
    scope: () => ({actor,route,source:scope}), operation:() => operation,
    review: async () => new Promise<typeof review>((done,reject) => {resolve=done;rejectRead=reject;}),
    save: async (...args) => {saves.push(args);if(deferSave)await new Promise<void>((done,reject)=>{finishSave=reason=>reason?reject(reason):done();});return 'screen';},
    changed: () => {},
  });
  return {owner,review,operation,saves,screen,
    deferSave:()=>{deferSave=true;}, finishSave:(reason?:Error)=>finishSave!(reason),
    deliver:(reason?:Error)=>reason?rejectRead!(reason):resolve!({...review,scope:{...scope}}), changeActor:()=>{actor='other';}, changeRoute:()=>{route='/elsewhere';}, replaceRoom:()=>{scope={...scope,roomIdentity:2};}};
}
const crop = {x:.25,y:.25,width:.5,height:.4};

test('confirmed crop removals submit once with a copied list and the reviewed source', async () => {
  const f=fixture(),opening=f.owner.open('screen');f.deliver();await opening;
  const token=f.owner.snapshot()!.owner,ids=['reviewed-overlay'];
  expect(f.owner.apply(token,crop,true)).toBe(true);
  f.deferSave();const saving=f.owner.save(token,true,ids);ids.push('later-change');
  expect(f.saves).toHaveLength(1);
  expect(f.saves[0]?.slice(2)).toEqual([crop,3,['reviewed-overlay']]);
  expect(await f.owner.save(token,true,['another-overlay'])).toBeNull();
  f.finishSave();expect(await saving).toBe('screen');
});

test('review and Apply remain local; only explicit Save submits copied reviewed source and revision', async () => {
  const f=fixture(), opening=f.owner.open('screen');f.deliver();expect(await opening).toBe(true);
  f.review.screen.title='Later external mutation';
  expect(f.owner.snapshot()?.review?.screen.title).toBe('Screen');
  expect(f.owner.apply(f.owner.snapshot()!.owner,crop,false)).toBe(false);
  const candidate={...crop};expect(f.owner.apply(f.owner.snapshot()!.owner,candidate,true)).toBe(true);candidate.x=.3;
  expect(f.owner.snapshot()?.candidate?.x).toBe(.25);
  expect(f.saves).toHaveLength(0);
  expect(await f.owner.save(f.owner.snapshot()?.owner??-1,true)).toBe('screen');
  expect(f.saves).toHaveLength(1);
  expect(f.saves[0]?.[1]).toMatchObject({title:'Screen',assetId:'asset'});
  expect(f.saves[0]?.slice(2)).toEqual([{x:.25,y:.25,width:.5,height:.4},3]);
  expect(f.owner.snapshot()).toBeNull();
});
for(const change of ['changeActor','changeRoute','replaceRoom','retire'] as const)
  test(`${change} retires a late review without exposing or selecting its Screen`,async()=>{
    const f=fixture(), opening=f.owner.open('screen');
    if(change==='retire')f.owner.retire();else f[change]();
    f.deliver();expect(await opening).toBe(false);expect(f.owner.snapshot()).toBeNull();expect(f.saves).toHaveLength(0);
  });
test('scope replacement masks an existing proposal; stale callbacks cannot save or discard a new owner',async()=>{
  const f=fixture(), opening=f.owner.open('screen');f.deliver();await opening;
  f.owner.apply(f.owner.snapshot()!.owner,crop,true);f.replaceRoom();expect(f.owner.snapshot()).toBeNull();
  expect(await f.owner.save(f.owner.snapshot()?.owner??-1,true)).toBeNull();expect(f.saves).toHaveLength(0);
});
test('Clear is a local full-source proposal; unresolved semantic outcome forbids discard and duplicate Save',async()=>{
  const f=fixture(crop), opening=f.owner.open('screen');f.deliver();await opening;
  expect(f.owner.snapshot()?.review?.screen.crop).toEqual(crop);
  expect(f.owner.apply(f.owner.snapshot()!.owner,null,true)).toBe(true);expect(f.owner.snapshot()?.candidate).toBeNull();expect(f.saves).toHaveLength(0);
  f.operation.unknown=true;expect(f.owner.discard(f.owner.snapshot()!.owner)).toBe(false);expect(await f.owner.save(f.owner.snapshot()?.owner??-1,true)).toBeNull();
  expect(f.owner.snapshot()?.phase).toBe('proposal');
  f.operation.unknown=false;expect(f.owner.discard(f.owner.snapshot()!.owner)).toBe(true);expect(f.owner.snapshot()).toBeNull();
});

test('Cancel retires a pending readonly review while its controller may settle normally',async()=>{
  const f=fixture(), opening=f.owner.open('screen'), owner=f.owner.snapshot()!.owner;
  f.operation.pending=true;expect(f.owner.discard(owner)).toBe(true);
  f.deliver();expect(await opening).toBe(false);expect(f.owner.snapshot()).toBeNull();
  expect(f.operation.pending).toBe(true);expect(f.saves).toHaveLength(0);
});
test('old proposal callbacks cannot alter or Save a newly opened matching owner',async()=>{
  const f=fixture(), first=f.owner.open('screen');f.deliver();await first;
  const old=f.owner.snapshot()!.owner;f.owner.discard(old);
  const next=f.owner.open('screen');f.deliver();await next;
  expect(f.owner.apply(old,crop,true)).toBe(false);expect(f.owner.discard(old)).toBe(false);
  expect(await f.owner.save(old,true)).toBeNull();expect(f.saves).toHaveLength(0);
  expect(f.owner.snapshot()?.owner).not.toBe(old);
});

test('a pending semantic Save refuses discard; a late success cannot select a new actor or room',async()=>{
  const f=fixture(), opening=f.owner.open('screen');f.deliver();await opening;
  const owner=f.owner.snapshot()!.owner;f.owner.apply(owner,crop,true);f.deferSave();
  const saving=f.owner.save(owner,true);
  expect(f.owner.discard(owner)).toBe(false);expect(await f.owner.save(owner,true)).toBeNull();
  f.changeActor();f.changeRoute();f.replaceRoom();expect(f.owner.snapshot()).toBeNull();
  const replacement=f.owner.open('screen');f.deliver();expect(await replacement).toBe(true);
  const replacementOwner=f.owner.snapshot()!.owner;
  expect(f.owner.apply(replacementOwner,{...crop,x:.1},true)).toBe(true);f.finishSave();
  expect(await saving).toBeNull();expect(f.saves).toHaveLength(1);
  expect(f.owner.snapshot()?.owner).toBe(replacementOwner);expect(f.owner.snapshot()?.candidate?.x).toBe(.1);
});

test('explicit current review retains the visible Dialog candidate and numeric fields, and requires Apply again',async()=>{
  const f=fixture(), opening=f.owner.open('screen');f.deliver();await opening;
  const old=f.owner.snapshot()!.owner, visible={...crop,x:.1}, fields={x:'12',y:'25',width:'50',height:'40'};
  f.screen.title='Current peer title';
  const fresh=f.owner.reviewCurrent(old,visible,fields);visible.x=.2;fields.x='99';
  expect(f.owner.snapshot()?.candidate?.x).toBe(.1);expect(f.owner.snapshot()?.fields?.x).toBe('12');
  f.deliver();expect(await fresh).toBe(true);
  const view=f.owner.snapshot()!;
  expect(view.review?.screen.title).toBe('Current peer title');expect(view.phase).toBe('review');
  expect(view.candidate?.x).toBe(.1);expect(view.fields?.x).toBe('12');
  expect(await f.owner.save(view.owner,true)).toBeNull();expect(f.saves).toHaveLength(0);
  expect(f.owner.apply(old,crop,true)).toBe(false);
});
test('current review from an applied proposal preserves Clear absence and ignores retired completion',async()=>{
  const f=fixture(crop), opening=f.owner.open('screen');f.deliver();await opening;
  f.owner.apply(f.owner.snapshot()!.owner,null,true);
  const fresh=f.owner.reviewCurrent(f.owner.snapshot()!.owner);
  expect(f.owner.snapshot()?.candidate).toBeNull();f.changeRoute();f.deliver();
  expect(await fresh).toBe(false);expect(f.owner.snapshot()).toBeNull();expect(f.saves).toHaveLength(0);
});
test('malformed refresh candidates do not replace the reviewed source or start another read',async()=>{
  const f=fixture(), opening=f.owner.open('screen');f.deliver();await opening;
  const view=f.owner.snapshot()!;
  expect(await f.owner.reviewCurrent(view.owner,{...crop,width:2})).toBe(false);
  expect(f.owner.snapshot()).toBe(view);expect(f.saves).toHaveLength(0);
});

test('terminal Crop conflict retains the proposal and requires successful explicit fresh review despite Dismiss',async()=>{
  const f=fixture(), opening=f.owner.open('screen');f.deliver();await opening;
  const first=f.owner.snapshot()!.owner;f.owner.apply(first,crop,true);f.deferSave();const saving=f.owner.save(first,true);
  f.operation.unknown=true;expect(f.owner.discard(first)).toBe(false);expect(await f.owner.save(first,true)).toBeNull();
  f.operation.unknown=false;f.operation.conflict=true;f.finishSave(new Error('Terminal failure'));expect(await saving).toBeNull();
  expect(f.owner.snapshot()).toMatchObject({candidate:crop,phase:'proposal',reviewRequired:true,saving:false});
  f.operation.conflict=false; // Dismiss cannot turn the old frozen source into fresh authority.
  expect(f.owner.apply(first,crop,true)).toBe(false);expect(await f.owner.save(first,true)).toBeNull();expect(f.saves).toHaveLength(1);
  expect(f.owner.edit(first)).toBe(true);expect(f.owner.snapshot()?.reviewRequired).toBe(true);
  const fields={x:'25.0',y:'25',width:'50',height:'40'}, failed=f.owner.reviewCurrent(first,crop,fields);
  expect(f.owner.snapshot()).toMatchObject({reviewRequired:true,loading:true,candidate:crop,fields});
  f.deliver(new Error('Fresh read unavailable'));expect(await failed).toBe(false);
  const afterFailure=f.owner.snapshot()!;expect(afterFailure).toMatchObject({reviewRequired:true,loading:false,candidate:crop,fields});
  expect(f.owner.apply(afterFailure.owner,crop,true)).toBe(false);expect(await f.owner.save(afterFailure.owner,true)).toBeNull();
  const fresh=f.owner.reviewCurrent(afterFailure.owner);f.review.revision=4;f.deliver();expect(await fresh).toBe(true);
  const reviewed=f.owner.snapshot()!;expect(reviewed).toMatchObject({reviewRequired:false,phase:'review',candidate:crop,fields,review:{revision:4}});
  expect(await f.owner.save(reviewed.owner,true)).toBeNull();expect(f.saves).toHaveLength(1);
  expect(f.owner.apply(reviewed.owner,crop,true)).toBe(true);f.deferSave();const next=f.owner.save(reviewed.owner,true);f.finishSave();expect(await next).toBe('screen');expect(f.saves).toHaveLength(2);
});
test('late terminal failure cannot mark a replacement owner as requiring review',async()=>{
  const f=fixture(), opening=f.owner.open('screen');f.deliver();await opening;
  const first=f.owner.snapshot()!.owner;f.owner.apply(first,crop,true);f.deferSave();const saving=f.owner.save(first,true);
  f.changeActor();f.changeRoute();f.replaceRoom();expect(f.owner.snapshot()).toBeNull();
  const next=f.owner.open('screen');f.deliver();await next;const replacement=f.owner.snapshot()!.owner;
  f.owner.apply(replacement,{...crop,x:.1},true);f.operation.conflict=true;f.finishSave(new Error('Old terminal failure'));
  expect(await saving).toBeNull();expect(f.owner.snapshot()).toMatchObject({owner:replacement,candidate:{...crop,x:.1},reviewRequired:false});
});
