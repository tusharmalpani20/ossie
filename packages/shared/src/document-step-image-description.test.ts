import { expect, test } from 'bun:test';
import { documentStepImageDescription } from './document-step-image-description';

test('Step screenshot descriptions prefer explicit alternatives and otherwise use the instruction', () => {
  const step = Object.freeze({ title: 'Open the account menu', altText: '' });
  expect(documentStepImageDescription(step)).toBe('Open the account menu');
  expect(documentStepImageDescription({ ...step, altText: '  ' })).toBe('Open the account menu');
  expect(documentStepImageDescription({ ...step, altText: 'Account menu with Settings selected' })).toBe('Account menu with Settings selected');
  expect(documentStepImageDescription({ ...step, altText: 'Preserved', decorative: true })).toBe('');
  expect(step.altText).toBe('');
});
