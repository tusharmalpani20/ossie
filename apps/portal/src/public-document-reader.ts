import { DRAFT_MAX_ACTIONS, DRAFT_MAX_CANONICAL_BYTES, DRAFT_BODY_MAX_CHARACTERS, DRAFT_BODY_MAX_NODES, DRAFT_BODY_MAX_DEPTH, draftBodyLink, documentPublicationReadiness, validateDocumentAnnotations, validateDocumentCrop, validateDocumentMetadata, validateDraftCover, validateDocumentIcon, type DocumentDraft } from '@ossie/shared';
import { appearancePresetIds, validateAppearanceChoice, type AppearanceFontPairId } from '@ossie/shared';
export const publicDocumentThemes = appearancePresetIds;
export type PublicDocumentPayload={draft:DocumentDraft;publicationTheme:typeof publicDocumentThemes[number];publicationFontPair:AppearanceFontPairId};
export type PublicDocumentView={payload:PublicDocumentPayload|null;loading:boolean;unavailable:boolean;error:string};
function draftId(value:unknown):string { if(typeof value!=='string'||! /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value))return failure();return value; }
function draftSource(value:unknown) { if(value!==null){draftBodyLink(value);const url=new URL(value as string);if(url.search||url.hash)return failure();} }
const failure=()=>{throw new Error('The shared page response could not be confirmed.');};
function object(value:unknown,required:string[],optional:string[]=[]):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))return failure();const p=value as Record<string,unknown>;if(required.some(key=>!Object.hasOwn(p,key))||Object.keys(p).some(key=>![...required,...optional].includes(key)))return failure();return p;}
function text(value:unknown,max:number,min=0):string {if(typeof value!=='string'||value.length<min||value.length>max||value.includes('\0')||/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value))return failure();return value;}
function list(value:unknown,max:number):unknown[]{if(!Array.isArray(value)||value.length>max)return failure();return value;}
/** Strict bounded canonical projection shared by public reading and selected-copy review. */
export function validatePublishedDocumentDraft(raw:unknown):DocumentDraft {
    if(new TextEncoder().encode(JSON.stringify(raw)).byteLength>DRAFT_MAX_CANONICAL_BYTES)return failure();
    const d=object(raw,['schemaVersion','kind','title','summary','locale','cover','icon','tags','sections']);
    if(d.schemaVersion!==1||d.kind!=='document')return failure();
    validateDocumentIcon(d.icon);
    validateDocumentMetadata({locale:d.locale,tags:d.tags});validateDraftCover(d.cover);
    text(d.title,255,1);text(d.summary,2000);
    const ids=new Set<string>();let blocks=0;
    const id=(value:unknown)=>{const result=draftId(value);if(ids.has(result))return failure();ids.add(result);return result;};
    function body(raw:unknown){const b=object(raw,['type','content']);if(b.type!=='doc')return failure();let nodes=1,characters=0;
        function node(raw:unknown,depth:number,allowListItem=false){if(++nodes>DRAFT_BODY_MAX_NODES||depth>DRAFT_BODY_MAX_DEPTH)return failure();
            if ((raw as {type?:unknown})?.type==='markdown') { const source=object(raw,['type','text']); if(depth!==1||list(b.content,DRAFT_BODY_MAX_NODES).length!==1)return failure(); characters+=text(source.text,DRAFT_BODY_MAX_CHARACTERS).length; if(characters>DRAFT_BODY_MAX_CHARACTERS)return failure(); return; }
            const n=object(raw,['type','content'],['attrs']);const content=list(n.content,DRAFT_BODY_MAX_NODES);
            if(n.type==='paragraph'||n.type==='heading'){if(n.type==='heading'){const a=object(n.attrs,['level']);if(a.level!==2&&a.level!==3)return failure();}else if(n.attrs!==undefined)return failure();
                for(const inline of content){if(depth+1>DRAFT_BODY_MAX_DEPTH)return failure();if(++nodes>DRAFT_BODY_MAX_NODES)return failure();const i=object(inline,['type'],['text','marks']);if(i.type==='hardBreak'){if(Object.keys(i).length!==1)return failure();continue;}if(i.type!=='text')return failure();characters+=text(i.text,DRAFT_BODY_MAX_CHARACTERS).length;if(characters>DRAFT_BODY_MAX_CHARACTERS)return failure();for(const rawMark of i.marks===undefined?[]:list(i.marks,3)){const mark=object(rawMark,['type'],['attrs']);if(mark.type==='bold'||mark.type==='italic'){if(mark.attrs!==undefined)return failure();}else if(mark.type==='link'){const a=object(mark.attrs,['href','target','rel','class','title']);draftBodyLink(a.href);if(a.target!=='_blank'||a.rel!=='noopener noreferrer nofollow'||a.class!==null||a.title!==null)return failure();}else return failure();}}return;}
            if(n.type==='listItem'){if(!allowListItem)return failure();if(n.attrs!==undefined||!content.length||(content[0] as {type?:unknown})?.type!=='paragraph')return failure();content.forEach(child=>node(child,depth+1));return;}
            if(n.type!=='orderedList'&&n.type!=='bulletList')return failure();if(!content.length)return failure();if(n.type==='orderedList'){const a=object(n.attrs,['start']);if(!Number.isSafeInteger(a.start)||Number(a.start)<1||Number(a.start)>1000000)return failure();}else if(n.attrs!==undefined)return failure();for(const child of content){if((child as {type?:unknown})?.type!=='listItem')return failure();node(child,depth+1,true);}
        }for(const child of list(b.content,DRAFT_BODY_MAX_NODES))node(child,1);
    }
    for(const rawSection of list(d.sections,DRAFT_MAX_ACTIONS)){const section=object(rawSection,['id','title','blocks']);id(section.id);text(section.title,255,1);
        for(const rawBlock of list(section.blocks,DRAFT_MAX_ACTIONS)){if(++blocks>DRAFT_MAX_ACTIONS)return failure();const candidate=rawBlock as {type?:unknown};
            const keys=candidate?.type==='step'?['id','type','title','body','sourceUrl','assetId','altText','annotations']:candidate?.type==='header'?['id','type','title']:candidate?.type==='divider'?['id','type']:candidate?.type==='gif'?['id','type','assetId','altText']:['id','type','body'];
            const block=object(rawBlock,keys,candidate?.type==='step'?['crop','decorative']:candidate?.type==='gif'?['decorative']:[]);id(block.id);
            if(block.type==='header'){text(block.title,1000,1);continue;}if(block.type==='divider')continue;
            if(block.type==='step'){text(block.title,1000,1);body(block.body);draftSource(block.sourceUrl);if(block.assetId!==null)draftId(block.assetId);text(block.altText,1000);validateDocumentAnnotations(block.annotations);if(block.crop!==undefined)validateDocumentCrop(block.crop);}
            else if(block.type==='gif'){draftId(block.assetId);text(block.altText,1000);}
            else if(['text','tip','alert'].includes(block.type as string)){body(block.body);continue;}else return failure();
            if(block.decorative!==undefined&&block.decorative!==true)return failure();if(block.assetId!==null&&!block.decorative&&!String(block.altText).trim())return failure();
        }
    }
    const draft=structuredClone(raw) as DocumentDraft;if(!documentPublicationReadiness(draft).ready)return failure();
    return draft;
}
/** This transport check protects the renderer's bounded JSON shape; server materialization remains authoritative. */
export function validatePublicDocumentPayload(value:unknown):PublicDocumentPayload {
    const p=object(value,['draft','publicationTheme','publicationFontPair']);const appearance=validateAppearanceChoice({preset:p.publicationTheme,fontPair:p.publicationFontPair});if(!appearance)return failure();
    return {draft:validatePublishedDocumentDraft(p.draft),publicationTheme:appearance.preset,publicationFontPair:appearance.fontPair};
}


/** One mounted path owns one read at a time. Disposal aborts and ignores late responses. */
export class PublicDocumentReaderController {
    view:PublicDocumentView={payload:null,loading:false,unavailable:false,error:''};
    private queued=false;private active=true;private request:Promise<void>|null=null;private abort:AbortController|null=null;
    constructor(private path:string,private changed:()=>void,private transport:(input:Parameters<typeof fetch>[0],init?:Parameters<typeof fetch>[1])=>ReturnType<typeof fetch>=(input,init)=>globalThis.fetch(input,init),private options:{privatePreview?:boolean}={}){}
    refresh(required=false):Promise<void>{if(!this.active)return Promise.resolve();if(this.request){if(required)this.queued=true;return this.request;}this.abort=new AbortController();this.view={...this.view,loading:true,error:''};this.changed();
        const request=this.read(this.abort.signal);this.request=request;void request.finally(()=>{if(this.request===request){this.request=null;if(this.active&&this.queued){this.queued=false;void this.refresh();}}});return request;
    }
    private async read(signal:AbortSignal){try{const response=await this.transport(this.path,{credentials:this.options.privatePreview?'same-origin':'omit',cache:'no-store',signal});if(!this.active||signal.aborted)return;
        if(response.status===404||(this.options.privatePreview&&(response.status===401||response.status===403))){this.view={payload:null,loading:false,unavailable:true,error:''};this.changed();return;}
        if(!response.ok)throw new Error('We could not check this shared page.');
        const payload=validatePublicDocumentPayload(await response.json());if(!this.active||signal.aborted)return;
        const previous=this.view.payload;
        if(previous){if(JSON.stringify(previous.draft)!==JSON.stringify(payload.draft))return failure();payload.draft=previous.draft;}
        this.view={payload,loading:false,unavailable:false,error:''};
    }catch{if(!this.active||signal.aborted)return;this.view={...this.view,loading:false,error:'We could not confirm this shared page. Check your connection and retry.'};}
        if(this.active)this.changed();
    }
    /** A fresh public share read can deny access before the next scheduled reader check. */
    markUnavailable(){if(!this.active)return;this.abort?.abort();this.request=null;this.queued=false;this.view={payload:null,loading:false,unavailable:true,error:''};this.changed();}
    dispose(){this.active=false;this.abort?.abort();this.changed=()=>{};}
}
