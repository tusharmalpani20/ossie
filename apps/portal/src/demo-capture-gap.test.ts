import { expect, test } from 'bun:test';
import type { DemoDraft, DemoScreenshotScreen } from '@ossie/shared';
import { demoCaptureGapPresent } from './demo-capture-gap';
const chapterId='01K6M000000000000000000001',first='01K6M000000000000000000002',second='01K6M000000000000000000003';
const screen=(id:string):DemoScreenshotScreen=>({id,title:id,assetId:'01K6M000000000000000000009',altText:'Saved screenshot',width:80,height:48,fit:'contain',overlays:[]});
const draft=():DemoDraft=>({schemaVersion:1,kind:'demo',title:'Review',summary:'',cover:null,chapters:[{id:chapterId,title:'Prepare',screens:[screen(first),screen(second)]}]});
const gap={chapterId,previousScreenId:first,nextScreenId:second};
test('only the original Chapter and adjacent Screens own preparation; harmless labels leave the gap intact',()=>{
 const current=draft();expect(demoCaptureGapPresent(current,gap)).toBe(true);
 current.title='Updated title';current.chapters[0]!.title='Renamed Chapter';expect(demoCaptureGapPresent(current,gap)).toBe(true);
 current.chapters[0]!.screens.reverse();expect(demoCaptureGapPresent(current,gap)).toBe(false);
 current.chapters[0]!.screens.reverse();current.chapters[0]!.screens.splice(1,0,screen('01K6M000000000000000000004'));expect(demoCaptureGapPresent(current,gap)).toBe(false);
 current.chapters=[];expect(demoCaptureGapPresent(current,gap)).toBe(false);expect(demoCaptureGapPresent(null,gap)).toBe(false);
});
test('first, final and empty Chapter gaps cannot chase a newly inserted peer neighbor',()=>{
 const current=draft(),start={chapterId,previousScreenId:null,nextScreenId:first},end={chapterId,previousScreenId:second,nextScreenId:null};
 expect(demoCaptureGapPresent(current,start)).toBe(true);expect(demoCaptureGapPresent(current,end)).toBe(true);
 current.chapters[0]!.screens.unshift(screen('01K6M000000000000000000004'));expect(demoCaptureGapPresent(current,start)).toBe(false);
 current.chapters[0]!.screens.push(screen('01K6M000000000000000000005'));expect(demoCaptureGapPresent(current,end)).toBe(false);
 current.chapters[0]!.screens=[];const empty={chapterId,previousScreenId:null,nextScreenId:null};expect(demoCaptureGapPresent(current,empty)).toBe(true);
 current.chapters[0]!.screens.push(screen(first));expect(demoCaptureGapPresent(current,empty)).toBe(false);
});
