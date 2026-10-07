import type { DemoScreen, DemoScreenshotScreen } from '@ossie/shared';

/** Legacy capture fixtures must fail if their selected Screen becomes a card. */
export function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected a screenshot Screen fixture.');
  return screen;
}
