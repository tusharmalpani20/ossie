import { expect, test } from 'bun:test';
import type { DocumentDraft } from '@ossie/shared';
import { documentCaptureGapPresent } from './document-capture-gap';
const sectionId='01K6M000000000000000000001',first='01K6M000000000000000000002',second='01K6M000000000000000000003';
const draft=():DocumentDraft=>({schemaVersion:1,kind:'document',title:'Review',summary:'',locale:'en',cover:null,icon:null,tags:[],sections:[{id:sectionId,title:'Prepare',blocks:[{id:first,type:'divider'},{id:second,type:'divider'}]}]});
const gap={sectionId,previousBlockId:first,nextBlockId:second};
test('peer movement, deletion or new neighbor masks the original gap; harmless labels do not',()=>{
 const current=draft();expect(documentCaptureGapPresent(current,gap)).toBe(true);
 current.title='Updated title';current.sections[0]!.title='Renamed Section';expect(documentCaptureGapPresent(current,gap)).toBe(true);
 current.sections[0]!.blocks.reverse();expect(documentCaptureGapPresent(current,gap)).toBe(false);
 current.sections[0]!.blocks.reverse();current.sections[0]!.blocks.splice(1,0,{id:'01K6M000000000000000000004',type:'divider'});expect(documentCaptureGapPresent(current,gap)).toBe(false);
 current.sections=[];expect(documentCaptureGapPresent(current,gap)).toBe(false);expect(documentCaptureGapPresent(null,gap)).toBe(false);
});
test('start, end and empty gaps stay exact when a peer adds a block at the boundary',()=>{
 const current=draft(),start={sectionId,previousBlockId:null,nextBlockId:first},end={sectionId,previousBlockId:second,nextBlockId:null};
 expect(documentCaptureGapPresent(current,start)).toBe(true);expect(documentCaptureGapPresent(current,end)).toBe(true);
 current.sections[0]!.blocks.unshift({id:'01K6M000000000000000000004',type:'divider'});expect(documentCaptureGapPresent(current,start)).toBe(false);
 current.sections[0]!.blocks.push({id:'01K6M000000000000000000005',type:'divider'});expect(documentCaptureGapPresent(current,end)).toBe(false);
 current.sections[0]!.blocks=[];const empty={sectionId,previousBlockId:null,nextBlockId:null};expect(documentCaptureGapPresent(current,empty)).toBe(true);
 current.sections[0]!.blocks.push({id:first,type:'divider'});expect(documentCaptureGapPresent(current,empty)).toBe(false);
});
