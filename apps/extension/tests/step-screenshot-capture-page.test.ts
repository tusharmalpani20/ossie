import { expect, test } from 'bun:test';
import { readStepScreenshotCapturePage, type StepScreenshotCapturePagePorts } from '../src/step-screenshot-capture-page';

// Native ports are controlled here; this proves binding/read contracts, not an
// installed activeTab grant, Chrome serialization, recording or page pixels.
const origin = 'https://ossie.example';
const projectId = '01K6M000000000000000000001';
const contentId = '01K6M000000000000000000002';
const stepId = '01K6M000000000000000000003';
const actorUserId = '01K6M000000000000000000004';
const organizationId = '01K6M000000000000000000005';
const url = `${origin}/projects/${projectId}?view=documents&contentId=${contentId}`;
const scope = { origin, projectId, actorUserId, organizationId };
const hint = () => ({ version: 1, origin, projectId, actorUserId, organizationId,
  target: { contentId, generation: 2, stepId, baselineDigest: 'a'.repeat(64), causalSequence: '9' } });
function fixture() {
  const state = {
    tab: { id: 7, windowId: 4, url, title: 'Editor' }, nodes: [JSON.stringify(hint())],
    requests: [] as Array<Parameters<StepScreenshotCapturePagePorts['executeScript']>[0]>,
    currentCalls: 0, results: null as null | Array<{frameId:number;documentId?:string;result?:unknown}>,
    afterRead: (_count: number) => {}, unavailable: false
  };
  const ports: StepScreenshotCapturePagePorts = {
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
            expect(selector).toBe('script[type="application/json"][data-ossie-step-screenshot-capture-hint]');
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

test('explicit read owns the exact main document and returns only the checked one-shot target', async () => {
  const { state, ports } = fixture();
  expect(await readStepScreenshotCapturePage(scope, ports)).toEqual(hint());
  expect(state.requests.map(request => ({target:request.target,world:request.world}))).toEqual([
    { target: {tabId:7,frameIds:[0]}, world:'ISOLATED' },
    { target: {tabId:7,documentIds:['original-document']}, world:'ISOLATED' }
  ]);
  expect(state.currentCalls).toBe(3);
});
test('another origin, Project, view or malformed/duplicate Content URL never injects', async () => {
  for (const address of [url.replace(origin, 'https://foreign.example'), url.replace(projectId, contentId),
    url.replace('view=documents', 'view=media'), url.replace('view=documents', 'view=demos'), url.replace(contentId, '../content'),
    url + '&contentId=' + contentId, url + '&view=documents', url.replace('/projects/', '/other/'),
    url.replace('https://', 'https://user:password@')]) {
    const { state, ports } = fixture(); state.tab.url = address;
    await expect(readStepScreenshotCapturePage(scope, ports)).rejects.toThrow('The current editor could not be checked.');
    expect(state.requests).toHaveLength(0);
  }
});
test('absent inert hint is null only after the original document is freshly bound', async () => {
  const { state, ports } = fixture(); state.nodes = [];
  expect(await readStepScreenshotCapturePage(scope, ports)).toBeNull();
  expect(state.requests).toHaveLength(2);
});
test('multiple, oversized, malformed and foreign-scope hints fail generically', async () => {
  for (const nodes of [[JSON.stringify(hint()), JSON.stringify(hint())], ['x'.repeat(4097)], ['{'],
    [JSON.stringify({...hint(),projectId:contentId})],
    [JSON.stringify({...hint(),target:{...hint().target,contentId:stepId}})],
    [JSON.stringify({...hint(),actorUserId:stepId})], [JSON.stringify({...hint(),organizationId:stepId})],
    [JSON.stringify({version:1,origin,projectId,destination:{type:'existing',kind:'document',contentId}})]]) {
    const { state, ports } = fixture(); state.nodes = nodes;
    await expect(readStepScreenshotCapturePage(scope, ports)).rejects.toThrow('The current editor could not be checked.');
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
      await expect(readStepScreenshotCapturePage(scope, ports)).rejects.toThrow('The current editor could not be checked.');
    }
  }
});
test('missing/multiple/subframe/document-swapped results never bind a hint', async () => {
  for (const results of [[], [{frameId:0,result:{href:url,text:JSON.stringify(hint())}}],
    [{frameId:1,documentId:'original-document',result:{href:url,text:JSON.stringify(hint())}}],
    [{frameId:0,documentId:'one',result:{}},{frameId:0,documentId:'two',result:{}}]]) {
    const { state, ports } = fixture(); state.results = results;
    await expect(readStepScreenshotCapturePage(scope, ports)).rejects.toThrow('The current editor could not be checked.');
  }
  const { state, ports } = fixture();
  state.afterRead = count => { if(count===1)state.results=[{frameId:0,documentId:'replacement-document',result:{href:url,text:JSON.stringify(hint())}}]; };
  await expect(readStepScreenshotCapturePage(scope, ports)).rejects.toThrow('The current editor could not be checked.');
});
test('a same-document hint change or extra injected payload never silently selects another Step', async () => {
  const {state,ports}=fixture();
  state.afterRead=count=>{if(count===1)state.nodes=[JSON.stringify({...hint(),target:{...hint().target,causalSequence:'10'}})];};
  await expect(readStepScreenshotCapturePage(scope,ports)).rejects.toThrow('The current editor could not be checked.');
  const extra=fixture();extra.state.results=[{frameId:0,documentId:'original-document',result:{href:url,text:JSON.stringify(hint()),cookie:'private'}}];
  await expect(readStepScreenshotCapturePage(scope,extra.ports)).rejects.toThrow('The current editor could not be checked.');
});

test('the original scope is owned before a deferred native read and cannot retarget to caller mutations', async () => {
  for (const replaceHint of [false, true]) {
    const {state,ports}=fixture();
    const originalCurrent=ports.currentTab;
    let release!:(tab:Awaited<ReturnType<typeof originalCurrent>>)=>void;
    const first=new Promise<Awaited<ReturnType<typeof originalCurrent>>>(resolve=>{release=resolve;});
    let calls=0;ports.currentTab=()=>++calls===1?first:originalCurrent();
    const input={...scope};
    const pending=readStepScreenshotCapturePage(input,ports);
    input.projectId=stepId;input.origin='https://foreign.example';input.actorUserId=stepId;input.organizationId=stepId;
    if(replaceHint)state.nodes=[JSON.stringify({...hint(),projectId:input.projectId,origin:input.origin,actorUserId:input.actorUserId,organizationId:input.organizationId})];
    release({...state.tab});
    if(replaceHint)await expect(pending).rejects.toThrow('The current editor could not be checked.');
    else expect(await pending).toEqual(hint());
  }
});


test('optional Step selector must be singular, canonical and agree with the checked hint', async () => {
  const good = fixture(); good.state.tab.url += '&stepId=' + stepId;
  expect(await readStepScreenshotCapturePage(scope, good.ports)).toEqual(hint());
  for (const selector of ['&stepId=' + contentId, '&stepId=invalid', '&stepId=' + stepId + '&stepId=' + stepId]) {
    const {state, ports} = fixture(); state.tab.url += selector;
    await expect(readStepScreenshotCapturePage(scope, ports)).rejects.toThrow();
  }
});
test('strict injected payload data and private expected scope reject accessors without reading them', async () => {
  let reads = 0;
  const invalid = fixture(); invalid.state.results = [{frameId:0,documentId:'original-document',result:{
    href:url, get text() { reads++; return JSON.stringify(hint()); }
  }}];
  await expect(readStepScreenshotCapturePage(scope, invalid.ports)).rejects.toThrow();
  const badScope = {...scope, get actorUserId() { reads++; return actorUserId; }};
  const second = fixture(); await expect(readStepScreenshotCapturePage(badScope, second.ports)).rejects.toThrow();
  expect(second.state.currentCalls).toBe(0); expect(reads).toBe(0);
});


test('malformed private scope and explicit mismatching Content fail before injection', async () => {
  const hidden = {...scope}; Object.defineProperty(hidden, 'origin', {value:origin, enumerable:false});
  for (const input of [{...scope, actorUserId:'invalid'}, {...scope, organizationId:'invalid'},
    {...scope, origin:origin+'/'}, {...scope, contentId:stepId}, hidden,
    Object.assign(Object.create(scope), {}), {...scope, [Symbol('extra')]:true}]) {
    const {state, ports} = fixture();
    await expect(readStepScreenshotCapturePage(input, ports)).rejects.toThrow('The current editor could not be checked.');
    expect(state.requests).toHaveLength(0);
  }
});
