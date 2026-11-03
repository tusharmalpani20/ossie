import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { draftBodyIsEmpty, draftBodyToMarkdown, draftBodyToNative, materializeDraftBody, validateCanonicalDraftBody, type DraftBody } from './index';

const source = '# Heading\n\n**Bold** and *italic* with [link](https://example.test/?q=a#part).\n\n| A | B |\n| - | - |\n| x | y |\n\n```ts\nconst value = 1;\n```';
const markdown: DraftBody = { type: 'doc', content: [{ type: 'markdown', text: source }] };
function native(value: DraftBody) { const doc = new Y.Doc(); const fragment = draftBodyToNative(value); doc.getMap('body').set('value', fragment); return { doc, fragment }; }

test('Markdown source survives canonical/native round trips and concurrent text edits literally', () => {
  const {doc, fragment} = native(markdown);
  try {
    expect(materializeDraftBody(fragment)).toEqual(markdown);
    expect(draftBodyToMarkdown(materializeDraftBody(fragment))).toBe(source);
    const text = (fragment.get(0) as Y.XmlElement).get(0) as Y.XmlText;
    doc.transact(() => text.insert(text.length, '\n\nPeer text'));
    expect(draftBodyToMarkdown(materializeDraftBody(fragment))).toBe(source + '\n\nPeer text');
    expect(() => validateCanonicalDraftBody({type:'doc',content:[{type:'markdown',text:''}]})).not.toThrow();
    const empty = new Y.XmlFragment(); doc.getMap('body').set('empty', empty); empty.insert(0,[new Y.XmlElement('markdown')]);
    expect(materializeDraftBody(empty)).toEqual({type:'doc',content:[{type:'markdown',text:''}]});
  } finally { doc.destroy(); }
});

test('Markdown body grammar rejects extras, mixed representations, invalid text and formatting attributes', () => {
  for (const value of [
    {type:'doc',content:[{type:'markdown',text:'x',extra:true}]},
    {type:'doc',content:[{type:'markdown',text:'x'},{type:'paragraph',content:[]}]},
    {type:'doc',content:[{type:'markdown',text:'x'.repeat(100001)}]},
    {type:'doc',content:[{type:'markdown',text:'\u0000'}]},
    {type:'doc',content:[{type:'markdown',text:'\ud800'}]},
  ]) expect(() => validateCanonicalDraftBody(value)).toThrow();
  const {doc,fragment} = native(markdown);
  try { ((fragment.get(0) as Y.XmlElement).get(0) as Y.XmlText).format(0, 1, {bold:{}}); expect(() => materializeDraftBody(fragment)).toThrow(); }
  finally { doc.destroy(); }
});

test('legacy rich bodies convert to readable Markdown while literal syntax stays escaped', () => {
  const legacy: DraftBody = {type:'doc',content:[
    {type:'heading',attrs:{level:2},content:[{type:'text',text:'Heading'}]},
    {type:'paragraph',content:[{type:'text',text:'Literal # [x] * y'}, {type:'hardBreak'}, {type:'text',text:'bold',marks:[{type:'bold'}]}]},
    {type:'orderedList',attrs:{start:3},content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'Item'}]}]}]},
  ]};
  expect(draftBodyToMarkdown(legacy)).toBe('## Heading\n\nLiteral \\# \\[x\\] \\* y  \n**bold**\n\n3. Item');
});


test('empty source keeps empty-body reviews consistent with legacy empty paragraphs', () => {
  expect(draftBodyIsEmpty({type:'doc',content:[{type:'markdown',text:''}]})).toBe(true);
  expect(draftBodyIsEmpty({type:'doc',content:[{type:'markdown',text:'  \n\t'}]})).toBe(true);
  expect(draftBodyIsEmpty({type:'doc',content:[{type:'paragraph',content:[]}]})).toBe(true);
  expect(draftBodyIsEmpty(markdown)).toBe(false);
});

test('two peers can start typing into one new empty Markdown body and converge without conversion', () => {
  const a=new Y.Doc(), root=a.getMap('root'), body=new Y.XmlFragment();
  const source=new Y.XmlElement('markdown'); body.insert(0,[source]); root.set('body',body);
  const b=new Y.Doc(); Y.applyUpdate(b,Y.encodeStateAsUpdate(a));
  try {
    const peerBody=b.getMap('root').get('body') as Y.XmlFragment;
    const peerSource=peerBody.get(0) as Y.XmlElement;
    a.transact(()=>source.insert(0,[new Y.XmlText('Alpha')]));
    b.transact(()=>peerSource.insert(0,[new Y.XmlText('Beta')]));
    const left=Y.encodeStateAsUpdate(a),right=Y.encodeStateAsUpdate(b);
    Y.applyUpdate(a,right);Y.applyUpdate(b,left);
    const result=materializeDraftBody(body);
    expect(result).toEqual(materializeDraftBody(peerBody));
    const text=draftBodyToMarkdown(result);
    expect(text).toContain('Alpha');expect(text).toContain('Beta');
    expect(text.length).toBe(9);
  }finally{a.destroy();b.destroy();}
});
