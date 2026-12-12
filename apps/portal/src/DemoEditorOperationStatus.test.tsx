import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { initialDraftCollaborationView } from './draft-collaboration-view';
import { compactDemoStatus, demoEditorActionPending, demoEditorStatus, DemoEditorOperationStatus, type DemoEditorStatusContext } from './DemoEditorOperationStatus';
const context:DemoEditorStatusContext = {lifecycleOpen:false,moving:false,coverPending:false,labelProposals:false,destinationDirty:false,noteSettings:false,notePlacement:false,highlightSettings:false,highlightPlacement:false,ctaSettings:false,ctaPlacement:false,guidePlacement:false,positionDirty:false,appearanceDirty:false,hasDraft:true};
const panels = {guide:false,guideReview:false,deletingGuide:false,noteSettingsReview:false,noteReview:false,deletingNote:false,highlightReview:false,deletingHighlight:false,highlightSettingsReview:false,ctaReview:false,deletingCta:false,ctaSettingsReview:false,replacingScreen:false,cropReview:false};

test('Crop pending and unknown pause competing editor actions, while a settled Crop releases the guard',()=>{
  for(const phase of ['pending','unknown'] as const){
    const view={...initialDraftCollaborationView,demoScreenCrop:{pending:false,unknown:false,conflict:false,error:'',[phase]:true}};
    expect(demoEditorActionPending(view,false)).toBe(true);
    const status=demoEditorStatus(view,{...context,moving:true});
    expect(status).toBe(phase==='unknown'?'Screenshot Crop unverified · Check outcome':'Draft action awaiting confirmation · Editing paused');
  }
  expect(demoEditorActionPending(initialDraftCollaborationView,false)).toBe(false);
});
test('generation retirement preserves the original Crop Check even when the stale summary takes priority',()=>{
  const view={...initialDraftCollaborationView,stale:true,demoScreenCrop:{pending:true,unknown:true,conflict:false,error:''}};
  const summary=demoEditorStatus(view,context);
  expect(summary).toBe('Draft generation changed · Local proposals retained');
  const collaboration={...view,checkDemoScreenCrop:()=>{}} as Parameters<typeof DemoEditorOperationStatus>[0]['collaboration'];
  const html=renderToStaticMarkup(<DemoEditorOperationStatus collaboration={collaboration} summary={summary} panels={panels}/>);
  expect(html).toContain('Check Crop outcome');expect(html).toContain('disabled=""');expect(html).not.toContain('Reconnect &amp; check');
  expect(renderToStaticMarkup(<DemoEditorOperationStatus collaboration={collaboration} summary={summary} panels={{...panels,cropReview:true}}/>)).not.toContain('Check Crop outcome');
});
test('existing review priority and settled Crop errors retain explicit status',()=>{
  const view={...initialDraftCollaborationView,demoScreenCrop:{pending:false,unknown:false,conflict:false,error:'Review current source'}};
  expect(demoEditorStatus(view,context)).toBe('Draft action not applied · Review before retrying');
  expect(demoEditorStatus(view,{...context,lifecycleOpen:true})).toBe('Saved Demo review open · Editing paused');
});
test('local Crop proposal status stays distinct from semantic Save pending',()=>{
  const view={...initialDraftCollaborationView,connected:true,synced:true};
  expect(demoEditorStatus(view,{...context,cropProposal:true})).toBe('Crop proposal · Not saved');
  expect(demoEditorStatus(view,{...context,cropReview:true})).toBe('Crop review · Not applied');
  expect(demoEditorStatus(view,{...context,cropProposal:true,moving:true})).toBe('Draft action awaiting confirmation · Editing paused');
});

test('Guide drag does not move the canvas, while pending review and connection warnings stay visible',()=>{
  const collaboration = {...initialDraftCollaborationView, connected:true, synced:true} as Parameters<typeof DemoEditorOperationStatus>[0]['collaboration'];
  const summary = demoEditorStatus(collaboration,{...context,positionDirty:true});
  const props = { collaboration, summary, panels };
  expect(renderToStaticMarkup(<DemoEditorOperationStatus {...props} draggingGuide/>)).toContain('class="sr-only"');
  expect(renderToStaticMarkup(<DemoEditorOperationStatus {...props}/>)).toContain('class="draft-editor-status"');
  const lost = renderToStaticMarkup(<DemoEditorOperationStatus {...props} draggingGuide collaboration={{...collaboration,error:'Disconnected'}}/>);
  expect(lost).toContain('class="draft-editor-status"');
  expect(lost).toContain('Retry connection');
});

test('initial connection has truthful pending status and named failure Retry without claiming changes',()=>{
  const pending={...initialDraftCollaborationView};
  expect(demoEditorStatus(pending,{...context,hasDraft:false})).toBe('Connecting to the shared Draft…');
  const failed={...pending,error:"Couldn't connect to the shared Draft. Check your connection and try again."};
  const summary=demoEditorStatus(failed,{...context,hasDraft:false});
  expect(summary).toBe('Connection not confirmed');
  const collaboration={...failed,retry:()=>{}} as Parameters<typeof DemoEditorOperationStatus>[0]['collaboration'];
  const html=renderToStaticMarkup(<DemoEditorOperationStatus collaboration={collaboration} summary={summary} panels={panels}/>);
  expect(html).toContain('Retry connection');expect(html).not.toContain('Reconnect &amp; check');expect(html).not.toContain('Changes still');
  const pendingHtml=renderToStaticMarkup(<DemoEditorOperationStatus collaboration={{...collaboration,error:''}} summary={demoEditorStatus(pending,{...context,hasDraft:false})} panels={panels}/>);
  expect(pendingHtml).not.toContain('<button');expect(pendingHtml).not.toContain('unconfirmed');
});

test('header save progress never obscures a recovery warning', () => {
  expect(compactDemoStatus('Saving…', false)).toBe('Saving…');
  expect(compactDemoStatus('All changes saved', false)).toBe('✓ Saved');
  expect(compactDemoStatus('All changes saved', true)).toBeUndefined();
  expect(compactDemoStatus('Sync unconfirmed', false)).toBeUndefined();
});
