export const insertTools = [
  {name:'Add Guide',kind:'Guide',capture:'Choose Guide position',input:'demo-new-guide-title'},
  {name:'Add Highlight',kind:'Highlight',capture:'Place Highlight',input:'demo-highlight-name'},
  {name:'Add Text note',kind:'Text note',capture:'Place Text note',input:'demo-new-text-note-name'},
  {name:'Add CTA',kind:'CTA',capture:'Place CTA',input:'demo-new-cta-title'},
] as const;

/** The target visible before Enter must match the proposed placement after Enter. */
export async function checkKeyboardPlacement(
  tool: typeof insertTools[number],
  browser: (...args: string[]) => Promise<string>,
) {
  const wait = (condition: string) => browser('wait', '--fn', condition);
  const target = `.demo-editor-tools [aria-label="${tool.name}"]`;
  const guide = tool.kind === 'Guide';
  const selector = guide ? '.demo-guide-placement-capture .demo-guide-point, #demo-new-guide-marker'
    : '.demo-screen-image .demo-cta-placement-outline';
  const box = (x: number, y: number) => `(() => {
    const outline = document.querySelector('${selector}');
    if (!outline?.checkVisibility()) return false;
    const rect = outline.getBoundingClientRect(), stage = outline.parentElement.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom <= innerHeight &&
      Math.abs((rect.left-stage.left+${guide ? 'rect.width/2' : 0})/stage.width - ${x}) < .001 &&
      Math.abs((rect.top-stage.top+${guide ? 'rect.height/2' : 0})/stage.height - ${y}) < .001;
  })()`;
  const x = guide ? .5 : tool.kind === 'CTA' ? .4 : .3, y = guide ? .5 : tool.kind === 'CTA' ? .6 : .3;
  await browser('focus', target);
  await browser('press', 'Enter');
  await wait(box(x, y));
  await browser('press', 'ArrowRight');
  await browser('press', 'ArrowDown');
  await wait(box(x + .01, y + .01));
  await browser('press', 'Enter');
  await wait(`document.activeElement?.id===${JSON.stringify(tool.input)}`);
  await wait(box(x + .01, y + .01));
  await browser('press', 'Escape');
  await wait(`document.activeElement===document.querySelector('${target}')`);
}

/** Exercise existing settings, whose title and destination have different save rules. */
export async function checkSettingsDismissal(
  kind: string, width: number, browser: (...args: string[]) => Promise<string>,
) {
  const highlight = kind === 'Highlight';
  const field = highlight ? '#demo-highlight-name' : '#demo-new-cta-url';
  const value = highlight ? 'Check availability' : 'https://example.test/transfer';
  const button = (label: string) => browser('find', 'role', 'button', 'click', '--name', label, '--exact');
  const waitForKeep = () => browser('wait', '--fn', "document.activeElement?.textContent.trim()==='Keep editing'");
  await browser('wait', `[aria-label="Delete ${kind}"]:not(:disabled)`);
  if (!highlight) await browser('find', 'role', 'radio', 'click', '--name', 'External URL', '--exact');
  await browser('fill', field, value);
  await browser('press', 'Escape');
  await waitForKeep();
  await button('Keep editing');
  await browser('wait', '--fn', `document.querySelectorAll('[role=dialog]').length===1 && document.querySelector('${field}').value==='${value}'`);
  if (width === 1280) {
    await browser('mouse', 'move', '20', '20');
    await browser('mouse', 'down');
    await browser('mouse', 'up');
  } else await button('Close');
  await waitForKeep();
  await button('Discard changes');
  await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
}

/** Exercise the keyboard on a narrow screen. The owning test verifies no draft writes. */
export async function checkComposerDismissal(
  tool: typeof insertTools[number],
  browser: (...args: string[]) => Promise<string>,
  click: (label: string) => Promise<void>,
) {
  const field = '#' + tool.input;
  await browser('fill', field, 'Inspect quantity');
  await browser('press', 'Escape');
  await browser('wait', '--text', tool.kind === 'Guide' ? 'Discard this instruction?' : 'Discard these changes?');
  await click('Keep editing');
  await browser('wait', '--fn', `document.activeElement?.id===${JSON.stringify(tool.input)} && document.activeElement.value==='Inspect quantity'`);
  if (tool.kind === 'CTA') {
    await browser('focus', '#demo-new-cta-action');
    await browser('press', 'Space');
    await browser('wait', '--fn', "document.activeElement?.getAttribute('role')==='option'");
    await browser('press', 'Home');
    await browser('press', 'Enter');
    await browser('wait', '#demo-new-cta-action-error');
    await browser('focus', field);
    await browser('press', 'Enter');
    await browser('wait', '--fn', "document.activeElement?.id==='demo-new-cta-action' && document.activeElement.getAttribute('aria-describedby')==='demo-new-cta-action-error'");
  }
  if (tool.kind === 'Highlight') {
    await browser('focus', '[role=dialog] summary');
    await browser('press', 'Enter');
    await browser('wait', 'details[open] #demo-highlight-tooltip');
    await browser('fill', '#demo-highlight-tooltip', 'a'.repeat(4001));
    await browser('focus', '[role=dialog] summary');
    await browser('press', 'Enter');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog] details[open]')");
    await browser('focus', field);
    await browser('press', 'Enter');
    await browser('wait', '--fn', "document.activeElement?.id==='demo-highlight-tooltip' && document.activeElement.getAttribute('aria-invalid')==='true'");
  }
  await browser('press', 'Escape');
  await browser('wait', '[data-keep-editing]');
  await click('Discard');
}
