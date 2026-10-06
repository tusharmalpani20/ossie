import type { DemoGuide, DemoOverlay } from './draft-types';

/** Fail a Guide-specific fixture assertion if its expected unit changes kind. */
export function requireGuide(overlay: DemoOverlay): DemoGuide {
  if (overlay.type !== 'guide') throw new Error('Expected a Guide in this fixture.');
  return overlay;
}
