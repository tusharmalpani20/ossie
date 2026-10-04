import { expect, test } from 'bun:test';
import { validatePublicationAppearance, type PublicationAppearance } from './publication-appearance';
const receipt = (): PublicationAppearance => ({
  content: { id: '01M439ZCFPAXQFA0KB3D5FM19F', projectId: '01M439ZCAT1TPJVKK3RZMFYKHW', kind: 'document' },
  appearance: { preset: 'midnight-signal', fontPair: 'atelier' },
});

test('current appearance supports independent approved pair for either content kind', () => {
  expect(validatePublicationAppearance(receipt())).toEqual(receipt());
  const demo = receipt(); demo.content.kind = 'demo';
  expect(validatePublicationAppearance(demo)).toEqual(demo);
});

test('rejects foreign metadata, unsupported choices and nonplain wire objects', () => {
  const good = receipt();
  for (const bad of [
    { ...good, publication: {} },
    { ...good, content: { ...good.content, organizationId: good.content.id } },
    { ...good, content: { ...good.content, kind: 'video' } },
    { ...good, content: { ...good.content, id: '81M439ZCFPAXQFA0KB3D5FM19F' } },
    { ...good, appearance: { ...good.appearance, preset: 'custom' } },
    { ...good, appearance: { ...good.appearance, fontPair: 'custom' } },
    { ...good, appearance: { preset: good.appearance.preset } },
    { ...good, appearance: { ...good.appearance, savedAt: '2026-10-04T00:00:00.000Z' } },
    Object.assign(Object.create({ inherited: true }), good),
    { ...good, content: Object.assign(Object.create(null), good.content) },
    { ...good, [Symbol('hidden')]: true },
    null, [],
  ]) expect(validatePublicationAppearance(bad)).toBeNull();
});
