import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { initialDraftCollaborationView } from './draft-collaboration-view';
import { demoEditorActionPending, demoEditorStatus, DemoEditorOperationStatus, type DemoEditorStatusContext } from './DemoEditorOperationStatus';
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
