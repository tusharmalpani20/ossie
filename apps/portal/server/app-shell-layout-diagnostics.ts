// Read-only browser evidence for nested Link dialog rules during viewport changes.
export const inspectorLinkGeometry = `(() => {
  const dialog = document.querySelector('#document-body-link').closest('[role=dialog]');
  const style = getComputedStyle(dialog), rules = [];
  function inspect(list, conditions = []) {
    for (const rule of list) {
      if (rule.selectorText) {
        try {
          if (dialog.matches(rule.selectorText)) rules.push({selector: rule.selectorText, css: rule.style.cssText, conditions});
        } catch { /* Browser-specific unsupported selectors are irrelevant diagnostics. */ }
      }
      if (rule.cssRules) {
        const condition = rule.conditionText;
        inspect(rule.cssRules, condition ? [...conditions, {condition, matches: matchMedia(condition).matches}] : conditions);
      }
    }
  }
  for (const sheet of document.styleSheets) {
    try { inspect(sheet.cssRules); } catch { /* Cross-origin sheets cannot be inspected. */ }
  }
  return {
    width: innerWidth, clientWidth: document.documentElement.clientWidth,
    visualWidth: visualViewport?.width, matches640: matchMedia('(max-width: 639px)').matches,
    matches1049: matchMedia('(max-width: 1049px)').matches,
    rect: dialog.getBoundingClientRect().toJSON(), classes: dialog.className,
    style: {position: style.position, width: style.width, maxWidth: style.maxWidth,
      left: style.left, top: style.top, bottom: style.bottom, transform: style.transform,
      translate: style.translate, animation: style.animation},
    parent: dialog.parentElement.outerHTML.slice(0, 600), rules,
  };
})()`;

// Wrappers only record calls and invoke the original browser methods unchanged.
export const previewInteractionTrace = `(() => {
      const trace = window.previewTrace140 = [];
      const record = (kind, target, args) => trace.push({kind,time:performance.now(),target:target?.outerHTML?.slice(0,300),args,scrollY,focus:document.activeElement?.outerHTML?.slice(0,200),stack:new Error().stack?.split('\\n').slice(1,6)});
      document.addEventListener('focusin', e => record('focusin',e.target));
      document.addEventListener('scroll', e => record('scroll',e.target),true);
      const into = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function(...args) {record('scrollIntoView',this,args);return into.apply(this,args);};
      const to = window.scrollTo;
      window.scrollTo = function(...args) {record('scrollTo',null,args);return to.apply(this,args);};
      const focus = HTMLElement.prototype.focus;
      HTMLElement.prototype.focus = function(...args) {record('focus-before',this,args);const result=focus.apply(this,args);record('focus-after',this,args);return result;};
      return true;
    })()`;

export async function captureNativeFailure(
  browser: (...args: string[]) => Promise<string>,
  read: (code: string) => Promise<unknown>,
  evidencePrefix: string,
) {
  await browser('screenshot', `${evidencePrefix}.png`);
  await Bun.write(`${evidencePrefix}.json`, JSON.stringify(await read(
    '({focus:document.activeElement.outerHTML,fields:Array.from(document.querySelectorAll("input")).map(node=>({id:node.id,value:node.value,disabled:node.disabled,rect:node.getBoundingClientRect().toJSON()})),text:document.body.innerText,dialogs:Array.from(document.querySelectorAll("[role=dialog]")).map(node=>node.outerHTML)})',
  ), null, 2));
}
