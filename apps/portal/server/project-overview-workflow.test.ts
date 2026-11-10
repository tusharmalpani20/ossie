import {expect,test} from 'bun:test';
import type {TransactionSQL} from 'bun';
import {buildBlankDraft,createId} from '@ossie/shared';
import {overviewWorkflow} from './project-overview-workflow';
import {ApiError} from './core';

test('work summary uses authoritative saved source and never returns its private body bytes',async()=>{
 const projectId=createId(),built=buildBlankDraft('document','Unpublished guide','Private summary');
 const candidate={id:createId(),projectId,kind:'document',title:'Unpublished guide',updatedAt:'2026-10-06T12:00:00.123456+00:00',updatedBy:{id:createId(),name:'Editor'},hasPublication:false,stepCount:0,screenCount:null,state:Buffer.from(built.state).toString('base64'),projection:built.canonical,publicationId:null};
 const raw={publishedGuides:0,asOf:'2026-10-06T12:00:00.000Z',work:[candidate],expiringLinks:[]};
 const tx=(()=>{throw Error('Unpublished work requires no Publication reads');}) as unknown as TransactionSQL;
 const summary=await overviewWorkflow(tx,projectId,raw);
 expect(summary.work[0]).toEqual({id:candidate.id,projectId,kind:'document',title:candidate.title,updatedAt:'2026-10-06T12:00:00.123Z',updatedBy:candidate.updatedBy,hasPublication:false,stepCount:0,publicationState:'unpublished'});
 expect(JSON.stringify(summary)).not.toContain('Private summary');
 expect(JSON.stringify(summary)).not.toContain('projection');
 try{await overviewWorkflow(tx,projectId,{...raw,work:[{...candidate,projection:{...built.canonical,title:'Conflicting projection'}}]});throw Error('Expected source mismatch');}catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(503);}
});
