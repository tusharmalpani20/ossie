import {
 demoPublicationReadiness, validateDemoPublicationOperation,
 type DemoPublication, type DemoPublicationDetail,
} from '@ossie/shared';
import { demoPublicationRequest, validateDemoPublicationDraft, type DemoPublicationRequest } from './demo-publication-response';
import { publicationDraftDigest } from './document-publication-source';

const invalid = () => new Error('The published Demo could not be confirmed. Retry reading the published copy.');
// Reuse the shared metadata parser; this local envelope is never sent or persisted.
function metadata(value:unknown):DemoPublication {
 return validateDemoPublicationOperation({operationId:'00000000-0000-0000-0000-000000000000',publication:value}).publication;
}
function cancelled(signal:AbortSignal) {
 if(signal.aborted)throw new Error('The published Demo read was closed.');
}
/** Settle even when an injected transport ignores its signal; late replies carry no authority. */
async function wait<T>(pending:Promise<T>,signal:AbortSignal):Promise<T> {
 cancelled(signal);
 let abort!:()=>void;
 const closed=new Promise<never>((_,reject)=>{abort=()=>reject(new Error('The published Demo read was closed.'));signal.addEventListener('abort',abort,{once:true});});
 try {const result=await Promise.race([pending,closed]);cancelled(signal);return result;}
 finally {signal.removeEventListener('abort',abort);}
}

/** Reads one selected immutable copy; publisher identity is independent of the current reader. */
export async function readPrivateDemoPublication(
 expected:DemoPublication,signal:AbortSignal,request:DemoPublicationRequest=demoPublicationRequest,
):Promise<DemoPublicationDetail> {
 cancelled(signal);
 const frozen=metadata(expected);
 const raw:unknown=await wait(request(`/api/contents/${frozen.contentId}/publications/${frozen.id}`,undefined,{signal}),signal);
 return verifyPrivateDemoPublicationDetail(raw,signal,frozen);
}

/** Verifies already-read bytes without issuing another immutable detail request. */
export async function verifyPrivateDemoPublicationDetail(
 raw:unknown,signal:AbortSignal,expected:DemoPublication,
):Promise<DemoPublicationDetail> {
 cancelled(signal);
 const frozen=metadata(expected);
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.getPrototypeOf(raw)!==Object.prototype||Reflect.ownKeys(raw).length!==2||!Object.hasOwn(raw,'publication')||!Object.hasOwn(raw,'draft'))throw invalid();
 const detail=raw as {publication:unknown;draft:unknown};
 const publication=metadata(detail.publication);
 if(JSON.stringify(publication)!==JSON.stringify(frozen))throw invalid();
 validateDemoPublicationDraft(detail.draft);
 // Own the parsed projection before awaiting crypto; caller-owned transport objects cannot change it.
 const draft=structuredClone(detail.draft);
 if(draft.title!==publication.title||draft.summary!==publication.summary||draft.chapters.some(chapter=>chapter.screens.some(screen=>Object.hasOwn(screen,'crop'))))throw invalid();
 const readiness=demoPublicationReadiness(draft);
 if(!readiness.ready||Object.entries(readiness.counts).some(([key,value])=>publication[key as keyof typeof readiness.counts]!==value))throw invalid();
 const digest=await wait(publicationDraftDigest(JSON.stringify(draft)),signal);
 cancelled(signal);
 if(digest!==publication.source.draftDigest)throw invalid();
 return {publication,draft};
}
