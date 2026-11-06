import {expect,test} from 'bun:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {buildBlankDraft,buildCaptureDraft} from '@ossie/shared';
import {DraftCoverImage} from './DraftCoverImage';
import {DocumentReader} from './DocumentReader';
import {DemoPlayback} from './DemoPlayback';
import {beginDemoPlayback} from './demo-playback';
const id='01ARZ3NDEKTSV4RRFFQ69G5FAV', screenAsset='01ARZ3NDEKTSV4RRFFQ69G5FAW';
const cover={assetId:id,altText:'  चित्र <img src=x>  '}, failure=async()=>false;
test('cover renders only protected caller media with literal saved-language accessibility; null stays absent',()=>{
  const calls:string[]=[];
  const mediaUrl=(assetId:string,variant:'original'|'thumbnail')=>{calls.push(`${assetId}:${variant}`);return `/api/owned/media/${assetId}/${variant}`;};
  expect(renderToStaticMarkup(<DraftCoverImage cover={null} mediaUrl={mediaUrl} onMediaFailure={failure}/>)).toBe('');
  expect(calls).toEqual([]);
  const html=renderToStaticMarkup(<DraftCoverImage cover={cover} contentLanguage="hi-IN" mediaUrl={mediaUrl} onMediaFailure={failure}/>);
  expect(calls).toEqual([`${id}:original`]); expect(html).toContain(`src="/api/owned/media/${id}/original?coverRetry=0"`);
  expect(html).toContain('alt="  चित्र &lt;img src=x&gt;  "'); expect(html).toContain('lang="hi-IN"');
  expect(html).toContain('Loading cover image'); expect(html).not.toContain('<img src=x>');
  const decorative=renderToStaticMarkup(<DraftCoverImage cover={{...cover,decorative:true}} contentLanguage="hi-IN" mediaUrl={mediaUrl} onMediaFailure={failure}/>);
  expect(decorative).toContain('alt=""'); expect(decorative).not.toContain('lang="hi-IN"');
});
test('shared Document reader mounts cover in preview and publication contexts without adding a content item',()=>{
  const initial=buildBlankDraft('document','Example',''); if(initial.canonical.kind!=='document')throw Error('Expected Document');
  const draft={...initial.canonical,locale:'hi-IN',cover};
  for(const context of ['draft-preview','publication','public-link'] as const){
    const html=renderToStaticMarkup(<DocumentReader draft={draft} context={context} mediaUrl={assetId=>`/api/owned/media/${assetId}/original`} onMediaFailure={failure}/>);
    expect(html).toContain('draft-cover-image'); expect(html).toContain('alt="  चित्र &lt;img src=x&gt;  "');
    expect(html.match(/class="draft-cover-image"/g)).toHaveLength(1);
    expect(html).not.toContain('<article');
    expect(html).not.toContain('Current Step progress');
  }
});
test('Demo private/public cover preserves first Screen journey and existing progress',()=>{
  const initial=buildCaptureDraft('demo','Example','',[{assetId:screenAsset,width:800,height:600,instruction:'First Screen',altText:'Screenshot',sourceUrl:null,click:{x:.2,y:.3}}]);
  if(initial.canonical.kind!=='demo')throw Error('Expected Demo');
  const draft={...initial.canonical,cover}; expect(beginDemoPlayback(draft)).toEqual(beginDemoPlayback(initial.canonical));
  for(const media of [{projectId:'owned'},{publicMediaBase:'/api/public/owned/media'},{privatePreviewMediaBase:'/api/preview/owned/media'}] as const){
    const html=renderToStaticMarkup(<DemoPlayback {...media} draft={draft} snapshotKey="saved" verified onClose={()=>{}} onFailure={failure}/>);
    expect(html).toContain('draft-cover-image'); expect(html).toContain('Screen 1 of 1'); expect(html).toContain('First Screen');
    const base='projectId' in media?'/api/projects/owned/media':'publicMediaBase' in media?media.publicMediaBase:media.privatePreviewMediaBase;
    expect(html).toContain(`${base}/${id}/original?coverRetry=0`);
  }
});
