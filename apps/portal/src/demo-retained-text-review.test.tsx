import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DemoDraft, DemoTextNote } from '@ossie/shared';
import { DemoRetainedGuideReview } from './DemoRetainedGuideReview';

test('retained Text note review renders safe rich content and rectangle without inventing navigation', () => {
  const note: DemoTextNote = {id:'note',type:'text',title:'Review <script>',rect:{x:.1,y:.2,width:.4,height:.3},enabled:true,
    body:{type:'doc',content:[{type:'heading',attrs:{level:3},content:[{type:'text',text:'Review checklist'}]},
      {type:'paragraph',content:[{type:'text',text:'Important',marks:[{type:'bold'}]},
        {type:'text',text:' read this',marks:[{type:'link',attrs:{href:'https://example.test/review',target:'_blank',rel:'noopener noreferrer nofollow',class:null,title:null}}]}]}]}};
  const draft: DemoDraft = {schemaVersion:1,kind:'demo',title:'Demo',summary:'',cover:null,chapters:[]};
  const html = renderToStaticMarkup(<DemoRetainedGuideReview draft={draft} guide={note}/>);
  expect(html).toContain('Text note name:');
  expect(html).toContain('Review &lt;script&gt;');
  expect(html).toContain('<h3>');
  expect(html).toContain('<strong>Important</strong>');
  expect(html).toContain('href="https://example.test/review"');
  expect(html).toContain('rel="noopener noreferrer nofollow"');
  expect(html).toContain('Width 40.0%');
  expect(html).not.toContain('Destination:');
  expect(html).not.toContain('Action:');
  expect(html).not.toContain('Accessible text:');
});
