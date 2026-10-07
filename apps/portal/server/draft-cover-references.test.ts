import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import type { TransactionSQL } from "bun";
import type { MediaStorage } from "./media-storage";
import { documentRestoreMediaLocations } from "./document-restore-media-locations";
import { verifyDemoRestoreMedia } from "./demo-restore-media";
import { supportedCollaborationChange } from "./collaboration-differences";
import { assertRawDraftRecords } from "./collaboration-records";
import { buildBlankDraft, buildCaptureDraft, documentPublicationReadiness, demoPublicationReadiness } from '@ossie/shared';
import { collaborationScratch } from './collaboration-store';
import { retainedDraftAssets } from './draft-media-references';
import { duplicateMedia } from './content-duplication-source';
const coverId='01ARZ3NDEKTSV4RRFFQ69G5FAV', imageId='01ARZ3NDEKTSV4RRFFQ69G5FAW';
test('cover originals enter distinct Draft/history, visible copy and Publication collections', () => {
  for(const kind of ['document','demo'] as const){
    const doc=new Y.Doc();
    try{
      Y.applyUpdate(doc,buildCaptureDraft(kind,'Example','',[{assetId:imageId,width:800,height:600,instruction:'Step',altText:'Screenshot',sourceUrl:null,click:{x:.2,y:.3}}]).state);
      doc.getMap('draft').set('cover',{assetId:coverId,altText:'Cover image'});
      const snapshot=collaborationScratch(Y.encodeStateAsUpdate(doc));
      expect(retainedDraftAssets(snapshot)).toEqual([coverId,imageId]);
      expect(duplicateMedia(snapshot.draft).map(asset=>asset.id)).toEqual([coverId,imageId]);
      const readiness=snapshot.draft.kind==='document'?documentPublicationReadiness(snapshot.draft):demoPublicationReadiness(snapshot.draft);
      expect(readiness.assetIds).toEqual([coverId,imageId]); expect(readiness.counts.mediaCount).toBe(2);
      doc.getMap('draft').set('cover',{assetId:imageId,altText:'Shared image'});
      const shared=collaborationScratch(Y.encodeStateAsUpdate(doc));
      expect(retainedDraftAssets(shared)).toEqual([imageId]); expect(duplicateMedia(shared.draft)).toHaveLength(1);
    }finally{doc.destroy();}
  }
});

test('valid cover payload passes shape admission while save verifies its original', () => {
  for (const kind of ['document','demo'] as const) {
    const doc=new Y.Doc();
    try {
      const initial=buildBlankDraft(kind,'Example',''); Y.applyUpdate(doc,initial.state);
      const before=collaborationScratch(initial.state);
      doc.getMap('draft').set('cover',{assetId:coverId,altText:'Cover image'});
      const after=collaborationScratch(Y.encodeStateAsUpdate(doc));
      expect(supportedCollaborationChange(before.draft, after.draft)).toBe(true);
    } finally {doc.destroy();}
  }
});
test('Restore includes cover-only originals and independently names a reused screenshot original', async () => {
  const doc=new Y.Doc();
  try {
    Y.applyUpdate(doc,buildCaptureDraft('document','Example','',[{assetId:imageId,width:800,height:600,instruction:'Retained step',altText:'Screenshot',sourceUrl:null,click:{x:.2,y:.3}}]).state);
    doc.getMap('draft').set('cover',{assetId:imageId,altText:'Same image'});
    const named=documentRestoreMediaLocations(collaborationScratch(Y.encodeStateAsUpdate(doc)));
    expect([...named.titles]).toEqual([[imageId,['Document cover','Retained step']]]);
    doc.getMap('draft').set('cover',{assetId:coverId,altText:'Different cover'});
    expect([...documentRestoreMediaLocations(collaborationScratch(Y.encodeStateAsUpdate(doc))).titles.keys()].sort()).toEqual([coverId,imageId]);
    const demo=new Y.Doc();
    try {
      Y.applyUpdate(demo,buildBlankDraft('demo','Demo','').state);
      demo.getMap('draft').set('cover',{assetId:coverId,altText:'Cover only'});
      const calls:unknown[][]=[];
      const missingClaim=((_sql:TemplateStringsArray,...parameters:unknown[])=>{calls.push(parameters);return Promise.resolve([]);}) as unknown as TransactionSQL;
      const media=await verifyDemoRestoreMedia(missingClaim,{} as MediaStorage,'project','history',collaborationScratch(Y.encodeStateAsUpdate(demo)));
      expect(media).toEqual({required:1,available:0,missing:[{assetId:coverId,screenTitles:['Demo cover']}]});
      expect(calls).toEqual([[coverId,'project','project','history']]);
    } finally {demo.destroy();}
  }finally{doc.destroy();}
});

test('native cover metadata may rewrite ownership; reviewed client proposals fence stale Items', () => {
  for(const kind of ['document','demo'] as const) for(const covered of [false,true]) for(const mode of ['same','roundtrip']) {
    const doc=new Y.Doc();
    try {
      Y.applyUpdate(doc,buildBlankDraft(kind,'Example','').state);
      if(covered)doc.getMap('draft').set('cover',{assetId:coverId,altText:'Cover image'});
      const before=collaborationScratch(Y.encodeStateAsUpdate(doc));
      const original=before.draft.cover;
      if(mode === 'roundtrip') doc.getMap('draft').set('cover',{assetId:imageId,altText:'Temporary'});
      doc.getMap('draft').set('cover',original);
      const after=collaborationScratch(Y.encodeStateAsUpdate(doc));
      expect(after.draft).toEqual(before.draft);
      expect(()=>assertRawDraftRecords(before,after)).not.toThrow();
    }finally{doc.destroy();}
  }
});
