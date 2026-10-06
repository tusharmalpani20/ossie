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
test.each(['title','accessibleText','rect','style','destination','deleted','screenId','addition','removal'])('raw CTA %s changes stay forbidden without authoring commands',field=>{
    const f=fixture();try{const before=f.state();
        if(field==='title'||field==='accessibleText')(f.cta.get(field) as Y.Text).insert(0,'Changed ');
        else if(field==='rect')(f.cta.get('rect') as Y.Map<number>).set('x',.2);
        else if(field==='destination')(f.cta.get('destination') as Y.Map<unknown>).set('type','finish');
        else if(field==='addition'){const extra=new Y.Map<unknown>([['type','cta']]);f.overlays.set(createId(),extra);}
        else if(field==='removal')f.overlays.delete(f.id);
        else f.cta.set(field,field==='deleted'?true:field==='screenId'?createId():'neutral');
        expect(()=>assertFrozenDemoCtas(before,f.state())).toThrow('unsupported structure');
        if(field==='destination')expect(changedDemoGuideDestinations(before,f.state())).toEqual([]);
    }finally{f.doc.destroy();}
});
test.each(['text','rect','destination','style','temporaryText'])('canonical-equal CTA %s native writes also stay forbidden',field=>{
    const f=fixture();try{const before=f.state();f.doc.transact(()=>{
        if(field==='text'){const text=f.cta.get('title') as Y.Text;text.delete(0,text.length);text.insert(0,'Continue');}
        else if(field==='temporaryText'){const text=f.cta.get('title') as Y.Text;text.insert(2,'x');text.delete(2,1);}
        else if(field==='rect'){const rect=f.cta.get('rect') as Y.Map<number>;rect.set('x',.2);rect.set('x',.1);}
        else if(field==='destination'){const destination=f.cta.get('destination') as Y.Map<unknown>;destination.set('type','finish');destination.set('type','next');}
        else {f.cta.set('style','neutral');f.cta.set('style','primary');}
    });expect(()=>assertFrozenDemoCtas(before,f.state())).toThrow('unsupported structure');}finally{f.doc.destroy();}
});

test('actual mixed scratch/guard path accepts Guide prose and freezes visible/hidden CTA labels',()=>{
    const f=fixture();try{
        const before=collaborationScratch(f.state().state);
        (f.guide.get('title') as Y.Text).insert(0,'Peer ');
        const afterGuide=collaborationScratch(f.state().state);
        expect(()=>assertRawDraftRecords(before,afterGuide)).not.toThrow();
        expect(supportedCollaborationChange(before.draft,afterGuide.draft)).toBe(true);
        expect(JSON.stringify(collaborationChanges(before.draft,afterGuide.draft))).toBe('{"title":false,"summary":false,"sectionLabels":0,"headerLabels":0,"stepLabels":0,"chapterLabels":0,"screenLabels":0,"guideLabels":1,"guidePositions":0,"bodies":0,"addedText":[],"removedText":[]}');
        (f.cta.get('title') as Y.Text).insert(0,'Peer ');
        const afterCta=collaborationScratch(f.state().state);
        expect(()=>assertRawDraftRecords(afterGuide,afterCta)).toThrow('unsupported structure');
        expect(supportedCollaborationChange(afterGuide.draft,afterCta.draft)).toBe(false);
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
        const mixed=draft.chapters[0]!.screens[0]!,empty={...mixed,overlays:[]},guideOnly={...mixed,overlays:mixed.overlays.filter(overlay=>overlay.type==='guide')};
        expect(JSON.stringify(demoReplacementOverlaySummary(guideOnly,empty))).toBe('{"guidesRemoved":1,"guidesRestored":0,"keepGuides":false}');
        expect(demoReplacementOverlaySummary(mixed,empty)).toEqual({guidesRemoved:1,guidesRestored:0,keepGuides:false,ctasRemoved:1});
        expect(demoReplacementOverlaySummary(empty,mixed)).toEqual({guidesRemoved:0,guidesRestored:1,keepGuides:false,ctasRestored:1});
        expect(demoReplacementOverlaySummary(mixed,mixed)).toEqual({guidesRemoved:0,guidesRestored:0,keepGuides:true});
    }finally{f.doc.destroy();}
});
