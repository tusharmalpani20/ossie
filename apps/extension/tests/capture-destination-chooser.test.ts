import { expect, test } from 'bun:test';
import type { CaptureDestination, CaptureGapNeighbor, CaptureParentPage, CaptureEntryPage, CaptureDestinationReview, DraftKind } from '@ossie/shared';
import { CaptureDestinationChooser, type CaptureChooserRead } from '../src/capture-destination-chooser';
import type { ConnectionState } from '../src/extension-types';
const id = (n: number) => '01M42KX1QWGDZ4426A3XNFS4BW'.slice(0,20) + String(n).padStart(6,'0');
const connection = (): ConnectionState => ({
 instance: { origin: 'http://localhost:3000', label: 'Ossie local', id: id(8), protocolMajor: 1, capture: true },
 user: { id: id(9), name: 'Tester', email: 'tester@example.test' }, sessionExpiresAt: '2099-01-01T00:00:00Z',
 organization: { id: id(10), name: 'FactBook', slug: 'factbook', role: 'member', internalTheme: 'default' },
 project: { id: id(11), name: 'Wikipedia guides', slug: 'wikipedia', organizationId: id(10), role: 'member' },
 pendingSignIn: false, exchangeUnknown: false, signoutUnknown: false,
});
const query = { q: '', page: 1, pageSize: 25 as const };
function fixtures(kind: DraftKind = 'document', total = 27) {
 const content = { id: id(1), projectId: id(11), kind, title: ' Check article references ', generation: 2, revision: 17 };
 const parent = { id: id(2), title: ' Review sources ', position: 1, entryCount: total };
 const empty = { id: id(3), title: 'Final checks', position: 2, entryCount: 0 };
 const entries: CaptureGapNeighbor[] = Array.from({ length: total }, (_v,i) => ({ id: id(100+i),
  type: kind === 'document' ? 'step' : 'screen', title: `Action ${i+1}`, position: i+1, ordinal: i+1 }));
 const calls: { action: string; args: Record<string, unknown> }[] = [];
 const read: CaptureChooserRead = async (action,args) => {
  calls.push({ action, args: structuredClone(args) });
  if (action === 'captureDestinations') return { items: [content], total: 1, totalAll: 1, page: 1, pageSize: 25 };
  if (action === 'captureParents') return { content, items: [parent, empty], total: 2, page: 1, pageSize: 25 };
  if (action === 'captureEntries') {
   const selected = args.parentId === empty.id ? empty : parent;
   const current = Math.min(Number(args.page ?? 1), Math.max(1, Math.ceil(selected.entryCount / 25))), offset = (current-1)*25;
   const { entryCount, ...label } = selected;
   return { content, parent: label, previous: offset ? entries[offset-1] : null,
    items: selected === empty ? [] : entries.slice(offset,offset+25), total: entryCount, page: current, pageSize: 25 };
  }
  if (action === 'captureDestinationReview') {
   const dest = args.destination as Extract<CaptureDestination, { type: 'existing' }>;
   const previousId = 'previousBlockId' in dest.placement ? dest.placement.previousBlockId : dest.placement.previousScreenId;
   const nextId = 'nextBlockId' in dest.placement ? dest.placement.nextBlockId : dest.placement.nextScreenId;
   const selectedId = 'sectionId' in dest.placement ? dest.placement.sectionId : dest.placement.chapterId;
   const { entryCount: _count, ...label } = selectedId === empty.id ? empty : parent;
   const previous = entries.find(e => e.id === previousId) ?? null, next = entries.find(e => e.id === nextId) ?? null;
   return { content, gap: { kind, parent: label, position: next?.position ?? (previous?.position ?? 0)+1, previous, next } };
  }
  throw new Error(`Unexpected broker action: ${action}`);
 };
 return { kind, content, parent, empty, entries, calls, read };
}
function deferred() {
 let resolve!: (value: unknown) => void, reject!: (error: unknown) => void;
 const promise = new Promise<unknown>((yes,no) => { resolve = yes; reject = no; });
 return { promise, resolve, reject };
}
async function selected(controller: CaptureDestinationChooser, f: ReturnType<typeof fixtures>) {
 await controller.loadContents(); await controller.selectContent(f.content.id); await controller.selectParent(f.parent.id);
}

test('both kinds require explicit checked rows and exact gap review; no implicit selection or end on an earlier page', async () => {
 for (const kind of ['document','demo'] as const) {
  const f = fixtures(kind), controller = new CaptureDestinationChooser(connection(),kind,()=>{},()=>{},f.read);
  await controller.loadContents(); expect(controller.view.content).toBeNull();
  await controller.selectContent(id(999)); expect(f.calls.length).toBe(1);
  await controller.selectContent(f.content.id); expect(controller.view.parent).toBeNull();
  await controller.selectParent(id(999)); expect(f.calls.length).toBe(2);
  await controller.selectParent(f.parent.id);
  expect(controller.view.gaps.length).toBe(25); expect(controller.view.gaps[0]?.previous).toBeNull();
  expect(controller.view.gaps.at(-1)?.next?.id).toBe(id(124));
  expect(controller.view.gap).toBeNull(); expect(controller.view.destination).toBeNull();
  controller.selectGap(28); expect(controller.view.gap).toBeNull();
  controller.selectGap(2); expect(controller.view.destination).toBeNull();
  await controller.review();
  expect(controller.view.review?.content.title).toBe(' Check article references ');
  expect(controller.view.destination).toEqual({ type: 'existing', kind, contentId: f.content.id,
   expectedGeneration: 2, expectedRevision: 17, placement: kind === 'document'
    ? { sectionId: f.parent.id, previousBlockId: id(100), nextBlockId: id(101) }
    : { chapterId: f.parent.id, previousScreenId: id(100), nextScreenId: id(101) } });
  await controller.loadEntries(2);
  expect(controller.view.review).toBeNull(); expect(controller.view.gap).toBeNull();
  expect(controller.view.gaps.map(g => [g.position,g.previous?.id ?? null,g.next?.id ?? null]))
   .toEqual([[26,id(124),id(125)],[27,id(125),id(126)],[28,id(126),null]]);
  controller.selectGap(28); await controller.review(); expect(controller.view.review?.gap.next).toBeNull();
  await controller.selectParent(f.empty.id);
  expect(controller.view.gaps.map(g => [g.position,g.previous,g.next])).toEqual([[1,null,null]]);
  expect(controller.view.gap).toBeNull(); controller.selectGap(1); await controller.review();
  expect(controller.view.review?.gap.parent.id).toBe(f.empty.id);
  expect(f.calls.every(c => ['captureDestinations','captureParents','captureEntries','captureDestinationReview'].includes(c.action))).toBe(true);
  controller.dispose();
 }
});

test('all seven gaps in a six-block structural Document remain selectable without fabricating numbering', async () => {
 const f = fixtures('document',6);
 f.entries[0] = { id: id(100), type: 'header', title: 'Sources worth checking', position: 1, ordinal: null };
 for (let i=1;i<5;i++) f.entries[i]!.ordinal = i;
 f.entries[5] = { id: id(105), type: 'divider', title: null, position: 6, ordinal: null };
 const controller = new CaptureDestinationChooser(connection(),'document',()=>{},()=>{},f.read);
 await selected(controller,f); expect(controller.view.gaps.map(g => g.position)).toEqual([1,2,3,4,5,6,7]);
 for (let position=1;position<=7;position++) { controller.selectGap(position); await controller.review(); expect(controller.view.review?.gap.position).toBe(position); }
 expect(controller.view.review?.gap.previous?.type).toBe('divider');
});

test('changing search, content, parent and gap discards the previous explicit review and copied state cannot retarget it', async () => {
 const f=fixtures(), controller=new CaptureDestinationChooser(connection(),'document',()=>{},()=>{},f.read);
 await selected(controller,f); controller.selectGap(2); await controller.review();
 const copy=controller.view; copy.content!.id=id(900); copy.gaps[0]!.parent.id=id(901); copy.destination!.contentId=id(902);
 expect(controller.view.destination?.contentId).toBe(f.content.id); expect(controller.view.gaps[0]?.parent.id).toBe(f.parent.id);
 controller.selectGap(3); expect(controller.view.destination).toBeNull(); await controller.review();
 await controller.loadParents(); expect(controller.view.parent).toBeNull(); expect(controller.view.entries).toBeNull();
 expect(controller.view.destination).toBeNull(); await controller.selectParent(f.parent.id);
 await controller.selectContent(f.content.id); expect(controller.view.parent).toBeNull();
 await controller.loadContents({ ...query,q:' source %_\\ ' });
 expect(f.calls.at(-1)?.args).toEqual({kind:'document',q:'source %_\\',page:1,pageSize:25});
 expect(controller.view.content).toBeNull(); expect(controller.view.parents).toBeNull();
});

test('confirmed empty and literal no-match are distinct from malformed pages and failed reads', async () => {
 for (const [q,totalAll] of [['',0],['source %_\\',3]] as const) {
  const controller=new CaptureDestinationChooser(connection(),'document',()=>{},()=>{},async()=>({items:[],total:0,totalAll,page:1,pageSize:25}));
  await controller.loadContents({...query,q}); expect(controller.view.contents?.totalAll).toBe(totalAll); expect(controller.view.error).toBe('');
 }
 for (const reply of [{items:[],total:0,totalAll:3,page:1,pageSize:25}, {items:[],total:0,totalAll:0,page:1,pageSize:25,body:'secret'}]) {
  const controller=new CaptureDestinationChooser(connection(),'document',()=>{},()=>{},async()=>reply);
  await controller.loadContents(); expect(controller.view.contents).toBeNull(); expect(controller.view.error).not.toBe('');
 }
 const controller=new CaptureDestinationChooser(connection(),'document',()=>{},()=>{},async()=>{throw new Error('private server details');});
 await controller.loadContents(); expect(controller.view.contents).toBeNull(); expect(controller.view.error).not.toContain('private');
});

test('late Content, parent, entries and review responses cannot repopulate a superseded search', async () => {
 for (const action of ['captureDestinations','captureParents','captureEntries','captureDestinationReview']) {
  const f=fixtures(), pending=deferred(); let hold=false;
  const controller=new CaptureDestinationChooser(connection(),'document',()=>{},()=>{},(name,args)=>hold&&name===action?pending.promise:f.read(name,args));
  if (action!=='captureDestinations') await controller.loadContents();
  if (['captureEntries','captureDestinationReview'].includes(action)) await controller.selectContent(f.content.id);
  if (action==='captureDestinationReview') {await controller.selectParent(f.parent.id);controller.selectGap(2);}
  hold=true;
  const old=action==='captureDestinations'?controller.loadContents():action==='captureParents'?controller.selectContent(f.content.id)
   :action==='captureEntries'?controller.selectParent(f.parent.id):controller.review();
  hold=false; await controller.loadContents({...query,q:'new'}); await old;
  pending.resolve(await f.read(action,action==='captureDestinations'?{}:action==='captureParents'?{}:action==='captureEntries'?{parentId:f.parent.id}: {
   destination:{kind:'document',placement:{sectionId:f.parent.id,previousBlockId:id(100),nextBlockId:id(101)}}}));
  await Promise.resolve(); expect(controller.view.query.q).toBe('new'); expect(controller.view.content).toBeNull();
  expect(controller.view.entries).toBeNull(); expect(controller.view.review).toBeNull(); expect(controller.view.error).toBe('');
 }
});

test('context identity, session, role, kind and disposal clear private data and suppress late success or denial', async () => {
 const updates: ((c:ConnectionState)=>void)[]=[c=>{c.instance!.origin='http://localhost:3001';},c=>{c.instance!.id=id(18);},
  c=>{c.user!.id=id(19);},c=>{c.organization!.id=id(20);c.project!.organizationId=id(20);},c=>{c.project!.id=id(21);},
  c=>{c.sessionExpiresAt='2099-02-01T00:00:00Z';},c=>{c.project!.role='owner';},c=>{c.signoutUnknown=true;}];
 for (const update of updates) {
  const f=fixtures(), pending=deferred();let hold=false,lost=0;
  const controller=new CaptureDestinationChooser(connection(),'document',()=>{},()=>{lost++;},(a,b)=>hold?pending.promise:f.read(a,b));
  await selected(controller,f);hold=true;const old=controller.loadEntries();const next=connection();update(next);controller.setContext(next,'document');await old;
  pending.reject({status:403,message:'old secret'});await Promise.resolve();expect(controller.view.content).toBeNull();expect(controller.view.denied).toBe(false);expect(lost).toBe(0);
 }
 const f=fixtures(), controller=new CaptureDestinationChooser(connection(),'document',()=>{},()=>{},f.read);
 await selected(controller,f);controller.setContext(connection(),'demo');expect(controller.view.kind).toBe('demo');expect(controller.view.content).toBeNull();
 controller.dispose();await controller.loadContents();expect(controller.view.contents).toBeNull();
});

test('kind replacement retires every pending read before new-kind choices arrive', async () => {
 for (const kind of ['document','demo'] as const) for (const action of ['captureDestinations','captureParents','captureEntries','captureDestinationReview']) for (const denied of [false,true]) {
  const f=fixtures(kind), nextKind=kind==='document'?'demo':'document', next=fixtures(nextKind), pending=deferred();
  let held=false, lost=0, oldArgs: Record<string,unknown>={};
  const controller=new CaptureDestinationChooser(connection(),kind,()=>{},()=>{lost++;},(name,args)=>{
   if (held && name===action) { oldArgs=args; return pending.promise; }
   return (controller.view.kind===kind?f:next).read(name,args);
  });
  if (action!=='captureDestinations') await controller.loadContents();
  if (['captureEntries','captureDestinationReview'].includes(action)) await controller.selectContent(f.content.id);
  if (action==='captureDestinationReview') {await controller.selectParent(f.parent.id);controller.selectGap(2);}
  held=true;
  const old=action==='captureDestinations'?controller.loadContents():action==='captureParents'?controller.selectContent(f.content.id)
   :action==='captureEntries'?controller.selectParent(f.parent.id):controller.review();
  controller.setContext(connection(),nextKind);
  expect(controller.view.contents).toBeNull(); expect(controller.view.review).toBeNull();
  held=false; await controller.loadContents(); await old;
  if (denied) pending.reject({status:403,message:'obsolete private failure'});
  else pending.resolve(await f.read(action,oldArgs));
  await Promise.resolve();
  expect(controller.view.kind).toBe(nextKind); expect(controller.view.contents?.items[0]?.kind).toBe(nextKind);
  expect(controller.view.content).toBeNull(); expect(controller.view.parents).toBeNull(); expect(controller.view.entries).toBeNull();
  expect(controller.view.review).toBeNull(); expect(controller.view.destination).toBeNull();
  expect(controller.view.denied).toBe(false); expect(controller.view.error).toBe(''); expect(lost).toBe(0);
  controller.dispose();
 }
});

test('current denial clears every fact and is terminal; stale review discards target without inventing an insertion', async () => {
 for (const status of [401,403,404,409]) {
  const f=fixtures();let fail=false,lost=0;
  const controller=new CaptureDestinationChooser(connection(),'document',()=>{},()=>{lost++;},(a,b)=>fail?Promise.reject({status,message:'secret'}):f.read(a,b));
  await selected(controller,f);controller.selectGap(2);fail=true;await controller.review();
  expect(controller.view.content).toBeNull();expect(controller.view.contents).toBeNull();expect(controller.view.destination).toBeNull();
  expect(controller.view.stale).toBe(status===409);expect(controller.view.denied).toBe(status!==409);expect(lost).toBe(status===409?0:1);
  expect(controller.view.error).not.toContain('secret');fail=false;const before=f.calls.length;await controller.loadContents();
  expect(f.calls.length).toBe(status===409?before+1:before);
 }
});

test('mismatched parents, entries and fresh reviews fail instead of selecting alternate geometry', async () => {
 for (const action of ['captureParents','captureEntries','captureDestinationReview']) {
  const f=fixtures();const controller=new CaptureDestinationChooser(connection(),'document',()=>{},()=>{},async(a,b)=>{
   const result=await f.read(a,b);return a===action?{...result as object,content:{...f.content,revision:18}}:result;
  });
  await selected(controller,f);controller.selectGap(2);await controller.review();
  expect(controller.view.destination).toBeNull();expect(controller.view.review).toBeNull();expect(controller.view.error).not.toBe('');
 }
});

test('deadline settles a stalled read, late results stay retired, and reentrant changes prevent obsolete dispatch', async () => {
 const f=fixtures(), pending=deferred();let expire!:()=>void,retired=0;
 const controller=new CaptureDestinationChooser(connection(),'document',()=>{},()=>{},()=>pending.promise,callback=>{expire=callback;return()=>{retired++;};});
 const old=controller.loadContents();expect(controller.view.loading).toBe('contents');expire();await old;expect(controller.view.loading).toBeNull();expect(controller.view.contents).toBeNull();expect(controller.view.error).not.toBe('');
 pending.resolve(await f.read('captureDestinations',{}));await Promise.resolve();expect(controller.view.contents).toBeNull();expect(retired).toBe(1);
 let changing=true;
 const reentrant=new CaptureDestinationChooser(connection(),'document',()=>{if(changing){changing=false;reentrant.setContext(connection(),'demo');}},()=>{},f.read);
 const before=f.calls.length;await reentrant.loadContents();expect(f.calls.length).toBe(before);expect(reentrant.view.kind).toBe('demo');expect(reentrant.view.contents).toBeNull();
});

test('receipts with the same fences cannot contradict already checked labels, parent counts or gap geometry', async () => {
 const corruptions = [
  { action: 'captureParents', change: (raw: unknown) => { (raw as CaptureParentPage).content.title = 'Different Content'; } },
  { action: 'captureEntries', change: (raw: unknown) => { (raw as CaptureEntryPage).parent.title = 'Different Section'; } },
  { action: 'captureEntries', change: (raw: unknown) => { (raw as CaptureEntryPage).total = 26; } },
  { action: 'captureDestinationReview', change: (raw: unknown) => { (raw as CaptureDestinationReview).gap.parent.position = 2; } },
  { action: 'captureDestinationReview', change: (raw: unknown) => { (raw as CaptureDestinationReview).gap.next!.title = 'Different action'; } },
 ];
 for (const corruption of corruptions) {
  const f = fixtures();
  const controller = new CaptureDestinationChooser(connection(),'document',()=>{},()=>{},async(action,args) => {
   const raw = structuredClone(await f.read(action,args));
   if (action === corruption.action) corruption.change(raw);
   return raw;
  });
  await selected(controller,f); controller.selectGap(2); await controller.review();
  expect(controller.view.destination).toBeNull(); expect(controller.view.error).not.toBe('');
 }
});

test('an immediately expired deadline reports failure and reentrant transport retirement consumes late rejection', async () => {
 const f = fixtures();
 const immediate = new CaptureDestinationChooser(connection(),'document',()=>{},()=>{},f.read,expire=>{expire();return()=>{};});
 await immediate.loadContents(); expect(immediate.view.error).not.toBe(''); expect(f.calls.length).toBe(0);
 const pending = deferred();
 const reentrant = new CaptureDestinationChooser(connection(),'document',()=>{},()=>{},()=>{
  reentrant.setContext(connection(),'demo'); return pending.promise;
 });
 const old = reentrant.loadContents(); await old; pending.reject(new Error('Retired rejection'));
 await Promise.resolve(); expect(reentrant.view.kind).toBe('demo'); expect(reentrant.view.error).toBe('');
});

test('missing, expired, uncertain and foreign-Organization connection scopes withhold all chooser reads', async () => {
 const changes: ((c: ConnectionState) => void)[] = [
  c => { c.user = null; }, c => { c.instance!.capture = false; }, c => { c.instance!.origin = 'https://example.test/path'; },
  c => { c.sessionExpiresAt = '2000-01-01T00:00:00Z'; }, c => { c.pendingSignIn = true; }, c => { c.exchangeUnknown = true; },
  c => { c.signoutUnknown = true; }, c => { c.project!.organizationId = id(999); },
 ];
 for (const change of changes) {
  const f = fixtures(), selectedConnection = connection(); change(selectedConnection);
  const controller = new CaptureDestinationChooser(selectedConnection,'document',()=>{},()=>{},f.read);
  await controller.loadContents(); expect(controller.view.available).toBe(false); expect(f.calls.length).toBe(0);
  controller.setContext(connection(),'document'); await controller.loadContents(); expect(controller.view.available).toBe(true);
  expect(controller.view.contents?.items[0]?.id).toBe(f.content.id); controller.clear(); expect(controller.view.contents).toBeNull();
 }
});

test('sign-in expiry without context replacement hides checked choices and prevents further reads for both kinds', async () => {
 const originalNow=Date.now;let now=Date.parse('2030-01-01T00:00:00Z');Date.now=()=>now;
 try {
  for (const kind of ['document','demo'] as const) {
   now=Date.parse('2030-01-01T00:00:00Z');
   const c=connection();c.sessionExpiresAt=new Date(now+1000).toISOString();
   const f=fixtures(kind),controller=new CaptureDestinationChooser(c,kind,()=>{},()=>{},f.read);
   await selected(controller,f);controller.selectGap(2);await controller.review();
   expect(controller.view.destination?.contentId).toBe(f.content.id);
   now+=1001;
   expect(controller.view.available).toBe(false);expect(controller.view.contents).toBeNull();
   expect(controller.view.content).toBeNull();expect(controller.view.parents).toBeNull();
   expect(controller.view.entries).toBeNull();expect(controller.view.gaps).toEqual([]);
   expect(controller.view.review).toBeNull();expect(controller.view.destination).toBeNull();
   const before=f.calls.length;await controller.loadContents();await controller.loadParents();
   await controller.loadEntries();controller.selectGap(2);await controller.review();expect(f.calls.length).toBe(before);
   c.sessionExpiresAt=new Date(now+1000).toISOString();controller.setContext(c,kind);
   expect(controller.view.available).toBe(true);expect(controller.view.content).toBeNull();
   await controller.loadContents();expect(controller.view.contents?.items[0]?.id).toBe(f.content.id);
   controller.dispose();
  }
 } finally {Date.now=originalNow;}
});

test('responses across sign-in expiry cannot repopulate private choices or report obsolete access loss', async () => {
 const originalNow=Date.now;let now=Date.parse('2030-01-01T00:00:00Z');Date.now=()=>now;
 try {
  for (const kind of ['document','demo'] as const) for (const denied of [false,true]) {
   now=Date.parse('2030-01-01T00:00:00Z');const c=connection();c.sessionExpiresAt=new Date(now+1000).toISOString();
   const f=fixtures(kind),pending=deferred();let held=false,lost=0;
   const controller=new CaptureDestinationChooser(c,kind,()=>{},()=>{lost++;},(action,args)=>held?pending.promise:f.read(action,args));
   await selected(controller,f);controller.selectGap(2);held=true;const old=controller.review();
   expect(controller.view.loading).toBe('review');now+=1001;
   if(denied)pending.reject({status:403,message:'private obsolete denial'});
   else pending.resolve(await f.read('captureDestinationReview',{destination:{kind,placement:kind==='document'
    ?{sectionId:f.parent.id,previousBlockId:id(100),nextBlockId:id(101)}
    :{chapterId:f.parent.id,previousScreenId:id(100),nextScreenId:id(101)}}}));
   await old;expect(controller.view.available).toBe(false);expect(controller.view.content).toBeNull();
   expect(controller.view.review).toBeNull();expect(controller.view.destination).toBeNull();expect(lost).toBe(0);
   controller.dispose();
  }
  now=Date.parse('2030-01-01T00:00:00Z');const c=connection();c.sessionExpiresAt=new Date(now+1000).toISOString();
  const f=fixtures(),controller=new CaptureDestinationChooser(c,'document',()=>{now+=1001;},()=>{},f.read);
  await controller.loadContents();expect(f.calls.length).toBe(0);expect(controller.view.contents).toBeNull();controller.dispose();
 } finally {Date.now=originalNow;}
});

test('expiry during a denial notification suppresses the obsolete access-loss callback', async () => {
 const originalNow=Date.now;let now=Date.parse('2030-01-01T00:00:00Z');Date.now=()=>now;
 try {
  const c=connection();c.sessionExpiresAt=new Date(now+1000).toISOString();let lost=0;
  const controller=new CaptureDestinationChooser(c,'document',()=>{
   if(controller.view.denied)now+=1001;
  },()=>{lost++;},async()=>{throw {status:403};});
  await controller.loadContents();expect(controller.view.available).toBe(false);
  expect(controller.view.contents).toBeNull();expect(lost).toBe(0);controller.dispose();
 } finally {Date.now=originalNow;}
});

test('Project Admin can choose a capture destination as an ordinary Organization Member', async () => {
 const state = connection();
 state.project!.role = 'project_admin';
 for (const kind of ['document', 'demo'] as const) {
  const f = fixtures(kind);
  const chooser = new CaptureDestinationChooser(state, kind, () => {}, () => {}, f.read);
  await selected(chooser, f);
  expect(chooser.view.parent?.id).toBe(f.parent.id);
  chooser.dispose();
 }
});
