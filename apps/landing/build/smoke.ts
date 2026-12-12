// Local, standalone check against the production bundle. Never needs portal credentials.
import { chromium, type Page } from 'playwright-core';
import { preview } from 'vite';
import assert from 'node:assert/strict';

async function checkEditorMascot(page: Page, state: 'working' | 'resting', animated: boolean) {
  const mascot = page.locator('#edit .markup-tip img');
  await mascot.scrollIntoViewIfNeeded();
  await page.waitForFunction(
    ({ state, animated }) => {
      const image = document.querySelector<HTMLImageElement>('#edit .markup-tip img');
      return (
        image?.naturalWidth &&
        image.currentSrc.includes('ossie-' + state) &&
        image.currentSrc.includes('-animated') === animated
      );
    },
    { state, animated },
    { timeout: 5000 },
  );
}

async function check(page: Page, url: string, width: number) {
  page.setDefaultTimeout(6000);
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) failures.push(response.url());
  });
  const filmRequests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('.mp4') || /\/(product-launch|feature-walkthrough)[^/]*\.png$/.test(path)) {
      filmRequests.push(path);
    }
  });

  await page.goto(url);
  await button('Reset sample').waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.deepEqual(filmRequests, [], 'No film or poster downloads on first load');
  assert.equal(await button('Pause animation').count(), 0, 'Reduced motion starts on a still frame');
  assert.equal(await page.locator('.doodle').evaluate((svg) => svg.getAnimations({ subtree: true }).length), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width);
  assert.deepEqual(
    await page.evaluate(() =>
      Array.from(document.links)
        .filter((a) => a.hash && a.origin === location.origin && !document.getElementById(a.hash.slice(1)))
        .map((a) => a.href),
    ),
    [],
  );

  for (const [title, seconds] of [
    ['Watch film · 0:36', 36],
    ['Watch the walkthrough · 0:55', 55],
  ] as const) {
    await button(title).click();
    await page.waitForFunction(() => (document.querySelector('video')?.currentTime ?? 0) > 0.05);
    const duration = await page.locator('video').evaluate((v) => (v as HTMLVideoElement).duration);
    assert.ok(Math.abs(duration - seconds) < 0.2);
    await page.keyboard.press('Escape');
    await page.locator('video').waitFor({ state: 'detached' });
  }
  for (const label of ['Book a hike', 'Reserve 8:00 AM', 'Done', 'See the document']) await button(label).click();
  assert.equal(await tab('Document').getAttribute('aria-selected'), 'true');
  await button(/Reserve your spot/).click();
  await tab('Demo').click();
  for (const label of ['Book a hike', 'Reserve 8:00 AM', 'Done', 'Play again']) await button(label).click();
  await button('Restart sample capture').click();
  await button('Start sample capture').click();
  await button('Pause capture').click();
  await button('Resume capture').click();
  await button('Finish & review').click();
  const first = page.getByRole('checkbox').first();
  await first.click();
  if ((await page.getByRole('checkbox').count()) === 1) assert.ok(await button('Save sample draft').isDisabled());
  await first.click();
  await button('Save sample draft').click();
  await button('Try again').click();

  await button('Read the guide').click();
  await page
    .frameLocator('dialog iframe, [role=dialog] iframe')
    .getByRole('heading', { name: 'Book a hike at Cedar Ridge' })
    .waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await button('Try a branching demo').click();
  const dialog = page.getByRole('dialog');
  for (const name of [
    'I already booked',
    'Done',
    'Play again',
    'Book a hike',
    'Book a hike',
    'Reserve 8:00 AM',
    'Done',
  ]) {
    await dialog.getByRole('button', { name, exact: true }).click();
  }
  await dialog.getByText('See you on the trail!').waitFor();
  await button('Close').click();

  await button('Box').click();
  await checkEditorMascot(page, 'working', false);
  const stage = page.locator('#edit .annotation-stage');
  await stage.click({ position: { x: 60, y: 50 } });
  await page.getByLabel('Callout label').fill('Check the date');
  await button('Gold').click();
  await page.getByText('Check the date', { exact: true }).waitFor();
  await button('Highlight').click();
  await button('Ink').click();
  await stage.press('Enter');
  const ink = await stage.locator('.document-highlight').evaluate((mark) => {
    const style = getComputedStyle(mark);
    return style.stroke === style.color;
  });
  assert.ok(ink, 'Ink highlights should use the foreground color');
  await stage.getByRole('button', { name: /Box 2: Check the date/ }).focus();
  assert.equal(await button('Gold').getAttribute('aria-pressed'), 'true');
  await stage.press('Enter');
  await stage.locator('.document-highlight[data-annotation-color="highlight"]').waitFor();
  await button('Delete annotation').click();
  await button('Crop').click();
  await button('Cancel').click();
  await page.locator('#edit .annotation-stage:focus').waitFor();
  await button('Crop').click();
  await button('Apply crop').click();
  await page.locator('#edit .annotation-stage:focus').waitFor();
  await button('Redact').click();
  await checkEditorMascot(page, 'resting', false);
  await button('Apply redaction').click();
  await page.locator('#edit .annotation-stage:focus').waitFor();
  await page.locator('#edit img[src^="data:"]').waitFor();
  await button('Reset sample').click();
  await page.locator('#edit .annotation-stage img[src^="/example/"]').waitFor();
  await tab('Embed').click();
  await page.frameLocator('#teams iframe').getByRole('heading', { name: 'Book a hike at Cedar Ridge' }).waitFor();
  await tab('Export').click();
  for (const link of await page.locator('#teams a[download]').all()) {
    const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
    assert.equal(await download.failure(), null);
  }
  await button('Show example result').click();
  await page.getByRole('link', { name: 'Open example guide' }).waitFor();
  for (const name of ['Sales', 'Support', 'Operations', 'Onboarding']) {
    await tab(name).click();
    await page
      .locator('#examples [role=tabpanel]:not([inert]) img')
      .evaluate((img) => (img as HTMLImageElement).decode());
  }
  await page.getByText('Can I host Ossie myself?').click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await button(width <= 860 ? 'Navigation' : 'Product').click();
  await page.getByRole('menuitem', { name: 'Screenshot editor' }).click();
  await page.waitForURL('**/#edit');
  await page.goto('about:blank');
  await page.goto(url + '#examples');
  await button('Reset sample').waitFor();
  await page.waitForFunction(() => Math.abs(document.getElementById('examples')!.getBoundingClientRect().top) < 30);
  assert.deepEqual(failures, []);
  console.log('Passed at', width);
}

async function checkAnimation(page: Page, url: string) {
  await page.goto(url);
  const doodle = page.locator('.doodle');
  const movingParts = await doodle.evaluate((svg) =>
    svg.getAnimations({ subtree: true }).filter((animation) => animation.playState === 'running').length,
  );
  assert.equal(movingParts, 4, 'The pointer, trail, rays and sparkle animate together');
  const stage = page.locator('#try');
  await stage.scrollIntoViewIfNeeded();
  const control = (name: string) => stage.getByRole('button', { name });
  await control('Pause animation').click();
  await stage.evaluate((element) => {
    const top = element.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top - window.innerHeight + 125, behavior: 'instant' });
  });
  await control('Play animation').click();
  await stage.getByText('Three clicks captured!').waitFor({ timeout: 15000 });
  await stage.getByRole('tab', { name: 'Document', selected: true }).waitFor({ timeout: 6000 });
  await control('Pause animation').click();
  await control('Play animation').press('Space');
  await stage.getByRole('tab', { name: 'Demo', selected: true }).waitFor({ timeout: 6000 });
  await stage.locator('[role=tab][aria-selected=true]:focus').waitFor({ timeout: 2000 });
  await control('Restart sample capture').click();
  await control('Play animation').waitFor();
  await control('Book a hike').waitFor();
  await checkEditorMascot(page, 'working', true);
  await page.getByRole('button', { name: 'Redact', exact: true }).click();
  await checkEditorMascot(page, 'resting', true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await checkEditorMascot(page, 'resting', false);
  assert.equal(await doodle.evaluate((svg) => svg.getAnimations({ subtree: true }).length), 0);
  console.log('Passed animation, pause, restart and mascot motion preferences');
}

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
try {
  const browser = await chromium.launch({
    executablePath: process.env.PDF_CHROMIUM_EXECUTABLE || '/usr/bin/chromium',
    chromiumSandbox: true,
  });
  try {
    const animatedPage = await browser.newPage({
      viewport: { width: 1024, height: 768 },
      reducedMotion: 'no-preference',
    });
    await checkAnimation(animatedPage, server.resolvedUrls!.local[0]);
    await animatedPage.close();
    for (const width of [1280, 390, 320]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
      await check(page, server.resolvedUrls!.local[0], width);
      await page.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
