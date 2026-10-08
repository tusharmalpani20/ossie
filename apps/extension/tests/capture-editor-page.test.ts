import { expect, test } from 'bun:test';
import { readCaptureEditorPage, type CaptureEditorPagePorts } from '../src/capture-editor-page';

// Native ports are controlled here; this proves binding/read contracts, not an
// installed activeTab grant, Chrome serialization, recording or page pixels.
const origin = 'https://ossie.example';
const projectId = '01K6M000000000000000000001';
const contentId = '01K6M000000000000000000002';
const sectionId = '01K6M000000000000000000003';
const url = `${origin}/projects/${projectId}?view=documents&contentId=${contentId}`;
const scope = { origin, projectId };
const hint = () => ({ version: 1, origin, projectId, destination: {
  type: 'existing', kind: 'document', contentId, expectedGeneration: 2, expectedRevision: 9,
  placement: { sectionId, previousBlockId: null, nextBlockId: null }
} });
const demoHint = () => ({ version: 1, origin, projectId, destination: { type: 'existing', kind: 'demo', contentId,
  expectedGeneration: 2, expectedRevision: 9, placement: { chapterId: sectionId, previousScreenId: null, nextScreenId: null } } });
function fixture() {
  const state = {
    tab: { id: 7, windowId: 4, url, title: 'Editor' }, nodes: [JSON.stringify(hint())],
    requests: [] as Array<Parameters<CaptureEditorPagePorts['executeScript']>[0]>,
    currentCalls: 0, results: null as null | Array<{frameId:number;documentId?:string;result?:unknown}>,
    afterRead: (_count: number) => {}, unavailable: false
  };
  const ports: CaptureEditorPagePorts = {
    currentTab: async () => { state.currentCalls++; if (state.unavailable) throw Error('Native access unavailable'); return { ...state.tab }; },
    executeScript: async request => {
      state.requests.push(request);
      const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
      const previousLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
      let result: unknown;
      try {
        Object.defineProperty(globalThis, 'location', { configurable: true, value: { href: state.tab.url } });
        Object.defineProperty(globalThis, 'document', { configurable: true, value: {
          querySelectorAll: (selector: string) => {
            expect(selector).toBe('script[type="application/json"][data-ossie-capture-editor-hint]');
            return state.nodes.map(textContent => ({ textContent }));
          }
        } });
        result = request.func();
      } finally {
        for (const [key, descriptor] of [['document', previousDocument], ['location', previousLocation]] as const) {
          if (descriptor) Object.defineProperty(globalThis, key, descriptor);
          else Reflect.deleteProperty(globalThis, key);
        }
      }
      const results = state.results ?? [{ frameId: 0, documentId: 'original-document', result }];
      state.afterRead(state.requests.length);
      return results;
    }
  };
  return { state, ports };
}

test('explicit read owns the exact main document and returns only the checked saved destination', async () => {
  const { state, ports } = fixture();
  expect(await readCaptureEditorPage(scope, ports)).toEqual(hint());
  expect(state.requests.map(request => ({target:request.target,world:request.world}))).toEqual([
    { target: {tabId:7,frameIds:[0]}, world:'ISOLATED' },
    { target: {tabId:7,documentIds:['original-document']}, world:'ISOLATED' }
  ]);
  expect(state.currentCalls).toBe(3);
});
test('another origin, Project, view or malformed/duplicate Content URL never injects', async () => {
  for (const address of [url.replace(origin, 'https://foreign.example'), url.replace(projectId, contentId),
    url.replace('view=documents', 'view=media'), url.replace(contentId, '../content'),
    url + '&contentId=' + contentId, url + '&view=documents', url.replace('/projects/', '/other/'),
    url.replace('https://', 'https://user:password@')]) {
    const { state, ports } = fixture(); state.tab.url = address;
    await expect(readCaptureEditorPage(scope, ports)).rejects.toThrow('The current editor could not be checked.');
    expect(state.requests).toHaveLength(0);
  }
});
test('Demo route accepts only its exact checked Chapter gap and binds the original document twice', async () => {
  const { state, ports } = fixture(); state.tab.url = url.replace('view=documents', 'view=demos'); state.nodes = [JSON.stringify(demoHint())];
  expect(await readCaptureEditorPage(scope, ports)).toEqual(demoHint());
  expect(state.requests.map(request => request.target)).toEqual([{ tabId: 7, frameIds: [0] }, { tabId: 7, documentIds: ['original-document'] }]);
  const empty = fixture(); empty.state.tab.url = state.tab.url; empty.state.nodes = [];
  expect(await readCaptureEditorPage(scope, empty.ports)).toBeNull(); expect(empty.state.requests).toHaveLength(2);
});
test('editor route and hinted kind cannot disagree or switch during the native read', async () => {
  for (const [view, value] of [['demos', hint()], ['documents', demoHint()]] as const) {
    const { state, ports } = fixture(); state.tab.url = url.replace('view=documents', `view=${view}`); state.nodes = [JSON.stringify(value)];
    await expect(readCaptureEditorPage(scope, ports)).rejects.toThrow();
  }
  for (const phase of [1, 2]) {
    const { state, ports } = fixture(); state.tab.url = url.replace('view=documents', 'view=demos'); state.nodes = [JSON.stringify(demoHint())];
    state.afterRead = count => { if (count === phase) state.tab.url = url; };
    await expect(readCaptureEditorPage(scope, ports)).rejects.toThrow();
  }
});
test('absent inert hint is null only after the original document is freshly bound', async () => {
  const { state, ports } = fixture(); state.nodes = [];
  expect(await readCaptureEditorPage(scope, ports)).toBeNull();
  expect(state.requests).toHaveLength(2);
});
test('multiple, oversized, malformed and foreign-scope hints fail generically', async () => {
  for (const nodes of [[JSON.stringify(hint()), JSON.stringify(hint())], ['x'.repeat(4097)], ['{'],
    [JSON.stringify({...hint(),projectId:contentId})],
    [JSON.stringify({...hint(),destination:{...hint().destination,contentId:sectionId}})]]) {
    const { state, ports } = fixture(); state.nodes = nodes;
    await expect(readCaptureEditorPage(scope, ports)).rejects.toThrow('The current editor could not be checked.');
  }
});
test('navigation, active tab/window change or lost native authority discards a late read', async () => {
  for (const change of [(state:ReturnType<typeof fixture>['state'])=>{state.tab.url=url+'#changed';},
    (state:ReturnType<typeof fixture>['state'])=>{state.tab.id=8;},
    (state:ReturnType<typeof fixture>['state'])=>{state.tab.windowId=5;},
    (state:ReturnType<typeof fixture>['state'])=>{state.unavailable=true;}]) {
    for (const phase of [1,2]) {
      const { state, ports } = fixture();
      state.afterRead = count => { if (count === phase) change(state); };
      await expect(readCaptureEditorPage(scope, ports)).rejects.toThrow('The current editor could not be checked.');
    }
  }
});
test('missing/multiple/subframe/document-swapped results never bind a hint', async () => {
  for (const results of [[], [{frameId:0,result:{href:url,text:JSON.stringify(hint())}}],
    [{frameId:1,documentId:'original-document',result:{href:url,text:JSON.stringify(hint())}}],
    [{frameId:0,documentId:'one',result:{}},{frameId:0,documentId:'two',result:{}}]]) {
    const { state, ports } = fixture(); state.results = results;
    await expect(readCaptureEditorPage(scope, ports)).rejects.toThrow('The current editor could not be checked.');
  }
  const { state, ports } = fixture();
  state.afterRead = count => { if(count===1)state.results=[{frameId:0,documentId:'replacement-document',result:{href:url,text:JSON.stringify(hint())}}]; };
  await expect(readCaptureEditorPage(scope, ports)).rejects.toThrow('The current editor could not be checked.');
});
test('a same-document hint change or extra injected payload never silently selects another gap', async () => {
  const {state,ports}=fixture();
  state.afterRead=count=>{if(count===1)state.nodes=[JSON.stringify({...hint(),destination:{...hint().destination,expectedRevision:10}})];};
  await expect(readCaptureEditorPage(scope,ports)).rejects.toThrow('The current editor could not be checked.');
  const extra=fixture();extra.state.results=[{frameId:0,documentId:'original-document',result:{href:url,text:JSON.stringify(hint()),cookie:'private'}}];
  await expect(readCaptureEditorPage(scope,extra.ports)).rejects.toThrow('The current editor could not be checked.');
});

test('the original scope is owned before a deferred native read and cannot retarget to caller mutations', async () => {
  for (const replaceHint of [false, true]) {
    const {state,ports}=fixture();
    const originalCurrent=ports.currentTab;
    let release!:(tab:Awaited<ReturnType<typeof originalCurrent>>)=>void;
    const first=new Promise<Awaited<ReturnType<typeof originalCurrent>>>(resolve=>{release=resolve;});
    let calls=0;ports.currentTab=()=>++calls===1?first:originalCurrent();
    const input={...scope};
    const pending=readCaptureEditorPage(input,ports);
    input.projectId=sectionId;input.origin='https://foreign.example';
    if(replaceHint)state.nodes=[JSON.stringify({...hint(),projectId:input.projectId,origin:input.origin})];
    release({...state.tab});
    if(replaceHint)await expect(pending).rejects.toThrow('The current editor could not be checked.');
    else expect(await pending).toEqual(hint());
  }
});
