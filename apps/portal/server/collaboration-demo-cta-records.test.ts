import type { DemoScreen, DemoScreenshotScreen } from '@ossie/shared';
function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected captured Screenshot fixture');
  return screen;
}
import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildCaptureDraft,createId} from '@ossie/shared';
import {demoReplacementOverlaySummary} from './demo-screen-replacements';
import {assertFrozenDemoCtas} from './collaboration-demo-cta-records';
import {collaborationScratch} from './collaboration-store';
import {assertRawDraftRecords} from './collaboration-records';
import {supportedCollaborationChange,collaborationChanges} from './collaboration-differences';
import {changedDemoGuideDestinations} from './collaboration-demo-destination-causality';
function fixture(){
    const doc=new Y.Doc();Y.applyUpdate(doc,buildCaptureDraft('demo','Demo','',[{assetId:createId(),width:800,height:600,instruction:'Guide',altText:'Image',sourceUrl:null,click:{x:.5,y:.5}}]).state);
    const root=doc.getMap('draft'),overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>,screen=[...(root.get('screens') as Y.Map<Y.Map<unknown>>).values()][0]!,id=createId();
    const cta=new Y.Map<unknown>([['id',id],['type','cta'],['title',new Y.Text('Continue')],['accessibleText',new Y.Text('Continue reading')],['rect',new Y.Map<unknown>([['x',.1],['y',.2],['width',.3],['height',.1]])],['destination',new Y.Map<unknown>([['type','next']])],['trigger','click'],['enabled',true],['style','primary'],['screenId',screen.get('id')],['deleted',false]]);
    overlays.set(id,cta);(screen.get('overlayOrder') as Y.Array<string>).push([id]);
    return {doc,cta,id,overlays,guide:[...overlays.values()].find(value=>value.get('type')==='guide')!,state:()=>({state:Y.encodeStateAsUpdate(doc)})};
}
test('mixed CTA decoding preparation permits untouched nodes and unrelated Guide prose',()=>{
    const f=fixture();try{const before=f.state();(f.guide.get('title') as Y.Text).insert(0,'Peer ');expect(()=>assertFrozenDemoCtas(before,f.state())).not.toThrow();expect(changedDemoGuideDestinations(before,f.state())).toEqual([]);}finally{f.doc.destroy();}
});
test.each(['rect','style','destination','deleted','screenId','addition','removal'])('raw CTA %s changes stay forbidden without authoring commands',field=>{
    const f=fixture();try{const before=f.state();
        if(field==='rect')(f.cta.get('rect') as Y.Map<number>).set('x',.2);
        else if(field==='destination')(f.cta.get('destination') as Y.Map<unknown>).set('type','finish');
        else if(field==='addition'){const extra=new Y.Map<unknown>([['type','cta']]);f.overlays.set(createId(),extra);}
        else if(field==='removal')f.overlays.delete(f.id);
        else f.cta.set(field,field==='deleted'?true:field==='screenId'?createId():'neutral');
        expect(()=>assertFrozenDemoCtas(before,f.state())).toThrow('unsupported structure');
        if(field==='destination')expect(changedDemoGuideDestinations(before,f.state())).toEqual([]);
    }finally{f.doc.destroy();}
});
test.each(['rect','destination','style'])('canonical-equal CTA %s native writes also stay forbidden',field=>{
    const f=fixture();try{const before=f.state();f.doc.transact(()=>{
        if(field==='rect'){const rect=f.cta.get('rect') as Y.Map<number>;rect.set('x',.2);rect.set('x',.1);}
        else if(field==='destination'){const destination=f.cta.get('destination') as Y.Map<unknown>;destination.set('type','finish');destination.set('type','next');}
        else {f.cta.set('style','neutral');f.cta.set('style','primary');}
    });expect(()=>assertFrozenDemoCtas(before,f.state())).toThrow('unsupported structure');}finally{f.doc.destroy();}
});

test('actual mixed scratch/guard path accepts visible labels and freezes hidden CTA labels',()=>{
    const f=fixture();try{
        const before=collaborationScratch(f.state().state);
        (f.guide.get('title') as Y.Text).insert(0,'Peer ');
        const afterGuide=collaborationScratch(f.state().state);
        expect(()=>assertRawDraftRecords(before,afterGuide)).not.toThrow();
        expect(supportedCollaborationChange(before.draft,afterGuide.draft)).toBe(true);
        expect(JSON.stringify(collaborationChanges(before.draft,afterGuide.draft))).toBe('{"title":false,"summary":false,"sectionLabels":0,"headerLabels":0,"stepLabels":0,"chapterLabels":0,"screenLabels":0,"guideLabels":1,"guidePositions":0,"bodies":0,"addedText":[],"removedText":[]}');
        (f.cta.get('title') as Y.Text).insert(0,'Peer ');
        const afterCta=collaborationScratch(f.state().state);
        expect(()=>assertRawDraftRecords(afterGuide,afterCta)).not.toThrow();
        expect(supportedCollaborationChange(afterGuide.draft,afterCta.draft)).toBe(true);
        expect(collaborationChanges(afterGuide.draft,afterCta.draft)).toMatchObject({ctaLabels:1,guideLabels:0});
        f.cta.set('deleted',true);
        const screens=f.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>,screen=[...screens.values()][0]!,order=screen.get('overlayOrder') as Y.Array<string>;
        order.delete(order.toArray().indexOf(f.id),1);
        const hidden=collaborationScratch(f.state().state);
        (f.cta.get('accessibleText') as Y.Text).insert(0,'Hidden ');
        expect(()=>assertRawDraftRecords(hidden,collaborationScratch(f.state().state))).toThrow('unsupported structure');
    }finally{f.doc.destroy();}
});

test('replacement Audit distinguishes retained CTA removal/restore without changing Guide-only bytes',()=>{
    const f=fixture();try{
        const draft=collaborationScratch(f.state().state).draft;
        if(draft.kind!=='demo')throw Error('Expected Demo');
        const mixed=requireScreenshot(draft.chapters[0]!.screens[0]!),empty={...mixed,overlays:[]},guideOnly={...mixed,overlays:mixed.overlays.filter(overlay=>overlay.type==='guide')};
        expect(JSON.stringify(demoReplacementOverlaySummary(guideOnly,empty))).toBe('{"guidesRemoved":1,"guidesRestored":0,"keepGuides":false}');
        expect(demoReplacementOverlaySummary(mixed,empty)).toEqual({guidesRemoved:1,guidesRestored:0,keepGuides:false,ctasRemoved:1});
        expect(demoReplacementOverlaySummary(empty,mixed)).toEqual({guidesRemoved:0,guidesRestored:1,keepGuides:false,ctasRestored:1});
        expect(demoReplacementOverlaySummary(mixed,mixed)).toEqual({guidesRemoved:0,guidesRestored:0,keepGuides:true});
    }finally{f.doc.destroy();}
});

test('active CTA labels pass raw guards with optional truthful Audit counts and retained lifecycle causality',()=>{
 const f=fixture();try{const before=collaborationScratch(f.state().state);(f.cta.get('title') as Y.Text).insert(0,'Own 🐙 ');const after=collaborationScratch(f.state().state);expect(()=>assertRawDraftRecords(before,after)).not.toThrow();expect(supportedCollaborationChange(before.draft,after.draft)).toBe(true);expect(collaborationChanges(before.draft,after.draft)).toMatchObject({ctaLabels:1,guideLabels:0});expect(collaborationChanges(before.draft,before.draft)).not.toHaveProperty('ctaLabels');expect(changedDemoCtas(before,after)).toEqual([f.id]);expect(changedDemoGuideDestinations(before,after)).toEqual([]);}finally{f.doc.destroy();}
});
import {changedDemoCtas} from './collaboration-demo-cta-causality';

test.each(['title','accessibleText'])('equal-canonical active CTA %s text ownership remains a lifecycle barrier',field=>{
 const f=fixture();try{const before=collaborationScratch(f.state().state),text=f.cta.get(field) as Y.Text,value=text.toString();f.doc.transact(()=>{text.delete(0,text.length);text.insert(0,value);});const after=collaborationScratch(f.state().state);expect(after.draft).toEqual(before.draft);expect(()=>assertRawDraftRecords(before,after)).not.toThrow();expect(changedDemoCtas(before,after)).toEqual([f.id]);expect(collaborationChanges(before.draft,after.draft)).not.toHaveProperty('ctaLabels');}finally{f.doc.destroy();}
});
test.each(['id','type','trigger','enabled','screenId','deleted','titleContainer','accessContainer','rectWidth','destinationKey'])('CTA %s winning Item stays frozen for raw writes',field=>{
 const f=fixture();try{const before=f.state();if(field==='titleContainer')f.cta.set('title',new Y.Text('Continue'));else if(field==='accessContainer')f.cta.set('accessibleText',new Y.Text('Continue reading'));else if(field==='rectWidth'){const rect=f.cta.get('rect') as Y.Map<number>;rect.set('width',rect.get('width')!);}else if(field==='destinationKey'){const dest=f.cta.get('destination') as Y.Map<unknown>;dest.set('temporary',true);dest.delete('temporary');}else f.cta.set(field,f.cta.get(field));expect(()=>assertFrozenDemoCtas(before,f.state())).toThrow('unsupported structure');}finally{f.doc.destroy();}
});
test.each(['screen','chapter'])('CTA under hidden %s denies native label rewrites',parent=>{
 const f=fixture();try{const root=f.doc.getMap('draft'),collection=root.get(parent==='screen'?'screens':'chapters') as Y.Map<Y.Map<unknown>>;[...collection.values()][0]!.set('deleted',true);const before=f.state();(f.cta.get('title') as Y.Text).insert(0,'Hidden ');expect(()=>assertFrozenDemoCtas(before,f.state())).toThrow('unsupported structure');}finally{f.doc.destroy();}
});
