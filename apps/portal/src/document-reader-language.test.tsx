import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildBlankDraft, type DocumentDraft } from '@ossie/shared';
import { DocumentReader } from './DocumentReader';
import { DocumentReaderGif } from './DocumentReaderMedia';
import { DocumentBodyRenderer } from './DocumentBodyRenderer';

const mediaUrl = (id:string) => `/media/${id}`;
const onMediaFailure = async () => false;
function fixture():DocumentDraft {
    const draft=buildBlankDraft('document','प्रक्रिया <guide>','सारांश').canonical as DocumentDraft;
    draft.locale='hi-IN';
    draft.sections[0]!.title='शुरू करें';
    draft.sections[0]!.blocks=[{
        id:'step',type:'step',title:'लेख खोलें',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'पहला निर्देश'}]}]},
        assetId:'image',altText:'लेख का चित्र',sourceUrl:null,annotations:[{id:'box',type:'box',x:.1,y:.1,width:.2,height:.2,label:'संदर्भ'}],
    },{id:'header',type:'header',title:'अगला भाग'}];
    return draft;
}
test.each(['draft-preview','publication','public-link'] as const)('reader %s preserves authored language while generated labels remain English', context => {
    const draft=fixture();
    const html=renderToStaticMarkup(<DocumentReader draft={draft} context={context} mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />);
    expect(html).toMatch(/<section[^>]*class="document-reader document-draft-preview"[^>]*lang="en"/);
    expect(html).toMatch(/<h1[^>]*lang="hi-IN"[^>]*>.*प्रक्रिया &lt;guide&gt;<\/h1>/);
    expect(html).toMatch(/<p[^>]*lang="hi-IN"[^>]*>सारांश<\/p>/);
    expect(html).toContain('>शुरू करें</h2>');
    expect(html).toContain('lang="en">Step 1: </span>');
    expect(html).toMatch(/<div class="saved-document-reading" lang="hi-IN">.*<h3 class="saved-document-step-heading">.*लेख खोलें<\/h3>/);
    expect(html).toContain('<h3>अगला भाग</h3>');
    expect(html).toContain('class="document-saved-body" lang="hi-IN"><p><span>पहला निर्देश</span></p>');
    expect(html).toContain('alt="लेख का चित्र" lang="hi-IN"');
    expect(html).toMatch(/<ul[^>]+aria-label="Screenshot annotations"><li[^>]*>.*<span lang="hi-IN">संदर्भ<\/span>.*<\/li><\/ul>/);
    expect(html).not.toContain('Box 1:');
    expect(html).not.toContain('<li value="1">');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('Loading screenshot…');
    expect(draft.locale).toBe('hi-IN');
});
test.each(['draft-preview','publication','public-link'] as const)('reader %s keeps the authored icon decorative and preserves the title and snapshot', context => {
    const draft=fixture();draft.icon='👩🏽‍💻';
    const before=JSON.stringify(draft);
    const html=renderToStaticMarkup(<DocumentReader draft={draft} context={context} mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />);
    expect(html).toContain('class="document-reader-icon" aria-hidden="true">👩🏽‍💻</span>');
    expect(html).toMatch(/<h1[^>]*lang="hi-IN"[^>]*>.*प्रक्रिया &lt;guide&gt;<\/h1>/);
    expect(JSON.stringify(draft)).toBe(before);
    draft.icon=null;
    expect(renderToStaticMarkup(<DocumentReader draft={draft} context={context} mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />)).not.toContain('class="document-reader-icon"');
});
test('GIF authored descriptions declare language and decorative descriptions retain English interface language', () => {
    const gif={id:'gif',type:'gif' as const,assetId:'image',altText:'चलता चित्र'};
    const html=renderToStaticMarkup(<DocumentReaderGif gif={gif} contentLanguage="hi-IN" mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />);
    expect(html).toContain('class="document-reader-gif" lang="en"');
    expect(html).toContain('alt="चलता चित्र" lang="hi-IN"');
    expect(html).toContain('<span lang="hi-IN">चलता चित्र</span>');
    expect(html).toContain('Play GIF');
    const decorative=renderToStaticMarkup(<DocumentReaderGif gif={{...gif,decorative:true,altText:''}} contentLanguage="hi-IN" mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />);
    expect(decorative).toContain('alt=""');
    expect(decorative).toContain('<span>Decorative GIF</span>');
    expect(decorative).not.toContain('lang="hi-IN"');
});
test('shared body rendering leaves existing callers language inheritance unchanged', () => {
    expect(renderToStaticMarkup(<DocumentBodyRenderer body={{type:'doc',content:[]}} />)).toBe('<div class="document-saved-body"></div>');
});
