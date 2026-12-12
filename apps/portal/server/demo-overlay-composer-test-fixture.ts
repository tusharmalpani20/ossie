export const insertTools = [
  {name:'Add Guide',kind:'Guide',capture:'Choose Guide position',input:'demo-new-guide-title'},
  {name:'Add Highlight',kind:'Highlight',capture:'Place Highlight',input:'demo-highlight-name'},
  {name:'Add Text note',kind:'Text note',capture:'Place Text note',input:'demo-new-text-note-name'},
  {name:'Add CTA',kind:'CTA',capture:'Place CTA',input:'demo-new-cta-title'},
] as const;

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
