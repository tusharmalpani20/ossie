import { expect, test } from 'bun:test';
import { demoThumbnailDrop, demoThumbnailStep } from './demo-thumbnail-drop';

test('thumbnail drop addresses exact source-excluded gaps in both directions', () => {
  expect(demoThumbnailDrop('chapter', ['a', 'b', 'c', 'd'], 'a', 'd')).toEqual({ chapterId: 'chapter', previousScreenId: 'c', nextScreenId: 'd' });
  expect(demoThumbnailDrop('chapter', ['a', 'b', 'c', 'd'], 'd', 'a')).toEqual({ chapterId: 'chapter', previousScreenId: null, nextScreenId: 'a' });
  expect(demoThumbnailDrop('chapter', ['a', 'b', 'c'], 'a', null)).toEqual({ chapterId: 'chapter', previousScreenId: 'c', nextScreenId: null });
});
test('thumbnail drop ignores unchanged and retired destinations', () => {
  expect(demoThumbnailDrop('chapter', ['a', 'b', 'c'], 'b', 'c')).toBeNull();
  expect(demoThumbnailDrop('chapter', ['a', 'b', 'c'], 'c', null)).toBeNull();
  expect(demoThumbnailDrop('chapter', ['a', 'b'], 'gone', 'a')).toBeNull();
  expect(demoThumbnailDrop('chapter', ['a', 'b'], 'b', 'gone')).toBeNull();
});

test('single-step moves use source-excluded gaps and stop at both ends', () => {
  const ids = ['a', 'b', 'c'];
  expect(demoThumbnailStep('first', ids, 0, -1)).toBeNull();
  expect(demoThumbnailStep('first', ids, 2, 1)).toBeNull();
  expect(demoThumbnailStep('first', ids, 1, -1)).toEqual({ chapterId: 'first', previousScreenId: null, nextScreenId: 'a' });
  expect(demoThumbnailStep('first', ids, 1, 1)).toEqual({ chapterId: 'first', previousScreenId: 'c', nextScreenId: null });
});
