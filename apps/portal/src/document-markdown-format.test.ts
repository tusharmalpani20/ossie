import { expect, test } from 'bun:test';
import { formatMarkdown } from './document-markdown-format';
function apply(source:string,from:number,to:number,format:Parameters<typeof formatMarkdown>[3]) {
  const change=formatMarkdown(source,from,to,format);
  return {source:source.slice(0,change.from)+change.text+source.slice(change.to),change};
}
test('formatting wraps and unwraps selected words without changing adjacent text',()=>{
  const source='normal words here';
  const bold=apply(source,7,12,'bold');
  expect(bold.source).toBe('normal **words** here');
  expect(apply(bold.source,bold.change.selectFrom,bold.change.selectTo,'bold').source).toBe(source);
});
test('heading and list helpers affect only selected lines',()=>{
  const source='# Main\n\nplain paragraph\n\n### Other';
  expect(apply(source,10,14,'heading2').source).toBe('# Main\n\n## plain paragraph\n\n### Other');
  expect(apply('## First\nSecond',0,15,'numbers').source).toBe('1. First\n2. Second');
  expect(apply('First\nSecond',0,6,'heading2').source).toBe('## First\nSecond');
  expect(apply('First\nSecond',6,6,'heading3').source).toBe('First\n### Second');
  expect(apply('\nText',0,0,'paragraph').source).toBe('\nText');
});
test('link helper selects the URL for direct replacement',()=>{
  const {source,change}=apply('Read docs now',5,9,'link');
  expect(source).toBe('Read [docs](https://example.com) now');
  expect(source.slice(change.selectFrom,change.selectTo)).toBe('https://example.com');
});
