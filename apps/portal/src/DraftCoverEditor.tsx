import { draftControlReadinessMessage, type DraftControlReadiness } from "./draft-control-readiness";
import { useId, useRef, useState } from 'react';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import { Button } from '@ossie/ui/components/button';
import { IconButton } from '@ossie/ui/components/icon-button';
import { SaveChangesActionIcon, CancelChangesActionIcon, DeleteActionIcon, BackActionIcon } from '@ossie/ui/components/ossie-action-icons';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { Field, fieldDescription } from '@ossie/ui/components/field';
import { Textarea } from '@ossie/ui/components/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import type { DraftCoverReview } from './draft-cover-actions';
import type { MediaAsset } from './media-types';
import { ProjectMediaPicker } from './ProjectMediaPicker';
import { sameCoverReview, type useDraftCover } from './useDraftCover';
import './draft-metadata.css';
import './screenshot-replacement.css';
import './document-option-dialog.css';

export function DraftCoverEditor({saved,cover,projectId,disabled,onFailure,contentLanguage,readiness,compact=false}: {
  saved:DraftCoverReview|null;cover:ReturnType<typeof useDraftCover>;projectId:string;disabled:boolean;
  onFailure:(reason:unknown)=>Promise<boolean>;contentLanguage?:string;readiness?:DraftControlReadiness;compact?:boolean;
}){
  const id=useId(),description=useRef<HTMLTextAreaElement>(null),chooser=useRef<HTMLButtonElement>(null);
  const [picker,setPicker]=useState<string|null>(null),[candidate,setCandidate]=useState<{scope:string;asset:MediaAsset}|null>(null);
  const [retry,setRetry]=useState(0),[loaded,setLoaded]=useState(''),[failed,setFailed]=useState('');
  const currentImage=useRef<string|null>(null),currentScope=useRef<string|null>(null),chosenFocus=useRef(false);
  currentImage.current=null;currentScope.current=null;
  if(!saved)return <section className="draft-metadata-editor workspace-card"><h2>Cover</h2><p>The cover is unavailable until the authorized Draft is ready.</p></section>;
  const scope=JSON.stringify([cover.scopeKey,projectId,saved.contentId,saved.kind,saved.generation,saved.roomIdentity]);
  currentScope.current=scope;
  const proposal=cover.proposal,value=proposal?proposal.value:saved.value;
  const stale=!!proposal&&!sameCoverReview(proposal.review,saved);
  const retired=!!proposal&&(proposal.review.generation!==saved.generation||proposal.review.roomIdentity!==saved.roomIdentity);
  const locked=disabled||retired;
  const descriptionHelp=compact?'Describe the image. Up to 1,000 characters.':'Describe the full image. Maximum 1,000 characters. Your literal text is retained.';
  const imageKey=JSON.stringify([scope,value?.assetId,retry]),imageReady=loaded===imageKey,imageFailed=failed===imageKey;
  currentImage.current=imageKey;
  const original=(assetId:string)=>`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(assetId)}/original`;
  const chosen=candidate?.scope===scope&&candidate.asset.id===value?.assetId?candidate.asset:null;
  const purpose=[{value:'informative',label:'Informative cover'},{value:'decorative',label:'Decorative cover'}];
  function current(){return currentScope.current===scope&&cover.isCurrentScope();}
  function save(){
    if(!current()||locked)return;
    if(!cover.apply(imageReady?value?.assetId:undefined))requestAnimationFrame(()=>{if(current())description.current?.focus();});
  }
  function discard(){if(!current())return;cover.discard();requestAnimationFrame(()=>{if(current())chooser.current?.focus();});}
  return <section className={`draft-metadata-editor workspace-card${compact && !value && !proposal ? " draft-cover-empty" : ""}`} aria-label="Draft cover">
    <h2>Cover</h2>{(!compact||proposal)&&<p role={compact?'status':undefined}>{proposal?(compact?'Unsaved cover changes':'Unapplied cover · Not saved'):'Optional full image from this Project’s Media Library. No crop.'}</p>}
    {proposal&&(!compact||stale||retired)&&<div className="draft-metadata-current" role="status">
      <strong>{retired?'Draft room or generation changed':stale?'Current cover changed':'Current Draft cover'}</strong>
      <p>{retired?'Your proposal is retained. Discard it and reopen the current Draft before applying.':stale?'Your proposal is retained below. Review the current cover before replacing it.':'Apply replaces this saved cover with your proposal.'}</p>
      <p>{saved.value?`${saved.value.decorative?'Decorative cover':'Informative cover'} · ${saved.value.altText||'No description'}`:'No cover'}</p>
      {saved.value&&(!value||saved.value.assetId!==value.assetId)&&<div className="replacement-image"><img src={original(saved.value.assetId)} alt={saved.value.decorative?'':saved.value.altText} lang={saved.value.decorative?undefined:contentLanguage} referrerPolicy="no-referrer"/></div>}
      {stale&&!retired&&<Button type="button" variant="neutral" disabled={disabled} onClick={cover.reviewCurrent}>Review current cover</Button>}
      <Button type="button" variant="neutral" onClick={discard}>Use current cover</Button>
    </div>}
    <div className="draft-metadata-actions">
      <Button className={compact && !value && !proposal ? "draft-cover-choose-tile" : undefined} type="button" ref={chooser} data-cover-control="choose" variant="neutral" disabled={locked} onClick={()=>{if(!current()||locked)return;chosenFocus.current=false;setPicker(scope);}}>{compact && !value && !proposal && <EmptyStateIllustration kind="media" />}<span>{compact?'Choose image':'Choose cover from Library'}</span></Button>
      {value&&(compact ? <IconButton type="button" label="Remove cover" variant="neutral" disabled={locked} onClick={cover.clear}><DeleteActionIcon /></IconButton> : <Button type="button" variant="neutral" disabled={locked} onClick={cover.clear}>Clear cover</Button>)}
    </div>
    {value?<>
      {!imageFailed&&<div className="replacement-image" aria-busy={!imageReady}>
        <img key={imageKey} src={`${original(value.assetId)}?v=${retry}`} alt={value.decorative?'':value.altText} lang={value.decorative?undefined:contentLanguage} referrerPolicy="no-referrer"
          onLoad={()=>{if(currentImage.current!==imageKey||!current())return;setLoaded(imageKey);setFailed('');}}
          onError={()=>{if(currentImage.current!==imageKey||!current())return;setLoaded('');setFailed(imageKey);void onFailure(new Error('The cover image is unavailable.')).catch(()=>{});}}/>
      </div>}
      {!imageReady&&<div role={imageFailed?'alert':'status'}><p>{imageFailed?'Cover image unavailable. Your proposal is retained.':'Loading original cover image…'}</p>
        {imageFailed&&<Button type="button" variant="neutral" disabled={locked} onClick={()=>{if(current()&&!locked)setRetry(n=>n+1);}}>Retry cover image</Button>}</div>}
      {chosen&&<p>Selected image: {chosen.title} · {chosen.width} × {chosen.height}</p>}
      <Field id={`${id}-purpose`} label="Image purpose" help={compact?'Use decorative only if the image adds no information.':'Mark decorative only when the cover conveys no information.'}>
        <Select items={purpose} value={value.decorative?'decorative':'informative'} disabled={locked} onValueChange={next=>cover.changeDecorative(next==='decorative')}>
          <SelectTrigger id={`${id}-purpose`}><SelectValue/></SelectTrigger><SelectContent>{purpose.map(option=><SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      <Field id={`${id}-description`} label={value.decorative?'Cover description (optional)':'Cover description'} help={descriptionHelp} error={proposal?.error}>
        <Textarea ref={description} id={`${id}-description`} value={value.altText} maxLength={1000} rows={3} disabled={locked}
          aria-invalid={!!proposal?.error} aria-describedby={fieldDescription(`${id}-description`,descriptionHelp,proposal?.error)} onChange={event=>cover.changeAltText(event.target.value)}/>
      </Field>
      {chosen?.altText&&chosen.altText!==value.altText&&<div><p>Library description: {chosen.altText}</p><Button type="button" variant="neutral" disabled={locked} onClick={()=>cover.changeAltText(chosen.altText)}>Use Library description</Button></div>}
    </>:(!compact||proposal)&&<p>{proposal?(compact?'Save to remove the cover.':'Your proposal removes the cover. Apply to confirm.'):'No cover selected.'}</p>}
    {proposal?.notice&&<p className="error-banner" role="status">{proposal.notice}</p>}
    {(!compact||proposal)&&<div className="draft-metadata-actions">{compact ? <>
      <IconButton type="button" label="Cancel cover changes" variant="neutral" disabled={!proposal} onClick={discard}><CancelChangesActionIcon /></IconButton>
      <IconButton type="button" label="Save cover" disabled={locked||stale||!proposal||!!value&&!imageReady} onClick={save}><SaveChangesActionIcon /></IconButton>
    </> : <><Button type="button" disabled={locked||stale||!proposal||!!value&&!imageReady} onClick={save}>Apply cover</Button>
      {proposal&&<Button type="button" variant="neutral" onClick={discard}>Discard cover proposal</Button>}</>}</div>}
    {!compact&&disabled&&<p role={readiness?.checking?'status':undefined}>{draftControlReadinessMessage('cover',readiness)}</p>}
    <Dialog open={picker===scope&&!locked} onOpenChange={open=>{if(!open&&current())setPicker(null);}}>
      <DialogContent className={`document-option-dialog screenshot-replacement-dialog${compact?' draft-cover-picker':''}`} finalFocus={()=>!current()?false:chosenFocus.current&&description.current?.isConnected?description.current:chooser.current}><header className="document-option-header"><DialogTitle>{compact?'Choose cover':'Choose cover from Project Library'}</DialogTitle><DialogDescription className={compact?'sr-only':undefined}>{compact?'Select an image from this Project.':'Selection is a local proposal. Review the original image and its description before applying.'}</DialogDescription></header>
        <div className="document-option-body">
        <ProjectMediaPicker key={scope} projectId={projectId} mode="image" targetName="Cover" currentAssetId={value?.assetId??null} selected={chosen} disabled={locked} onFailure={reason=>current()?onFailure(reason):Promise.resolve(false)}
          onChoose={asset=>{if(!current()||locked||asset.projectId!==projectId||!['image/png','image/jpeg','image/webp','image/gif'].includes(asset.mimeType))return;
            setCandidate({scope,asset});cover.selectAsset(asset.id);chosenFocus.current=true;setPicker(null);}}/>
        </div>
        <footer className="document-option-footer"><IconButton type="button" label="Cancel image selection" variant="neutral" onClick={()=>{if(current())setPicker(null);}}><BackActionIcon /></IconButton></footer>
      </DialogContent>
    </Dialog>
  </section>;
}
