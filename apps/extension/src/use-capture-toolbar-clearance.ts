import { useLayoutEffect, type RefObject } from 'react';

const property = '--capture-toolbar-clearance';

/** Native focus must scroll recovery controls above the sticky capture actions. */
export function useCaptureToolbarClearance(toolbar: RefObject<HTMLElement | null>, active: boolean) {
  useLayoutEffect(() => {
    const element = toolbar.current;
    const owner = element?.closest<HTMLElement>('.extension-content');
    if (!active || !element || !owner) return;
    const previous = owner.style.getPropertyValue(property);
    const priority = owner.style.getPropertyPriority(property);
    const update = () => {
      const height = element.getBoundingClientRect().height;
      // The sticky toolbar stops at the content padding edge, above its viewport bottom.
      const inset = parseFloat(getComputedStyle(owner).paddingBottom) || 0;
      const clearance = height ? Math.ceil(height + inset) + 12 : 0;
      owner.style.setProperty(property, `${clearance}px`);
      const focused = document.activeElement;
      if (!height || !(focused instanceof HTMLElement) ||
        !element.closest('.capture-controls')?.contains(focused) || element.contains(focused)) return;
      const top = owner.getBoundingClientRect().top + owner.clientTop;
      const bottom = Math.min(top + owner.clientHeight - clearance, element.getBoundingClientRect().top - 12);
      const rect = focused.getBoundingClientRect();
      if (bottom <= top || (rect.top >= top && rect.bottom <= bottom)) return;
      // Resize can cover a control that already owns focus, without another Tab.
      // Scroll only this content owner; preserve focus and other page scroll positions.
      owner.scrollTop += (rect.top + rect.bottom) / 2 - (top + bottom) / 2;
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    observer.observe(owner);
    update();
    return () => {
      observer.disconnect();
      if (previous) owner.style.setProperty(property, previous, priority);
      else owner.style.removeProperty(property);
    };
  }, [toolbar, active]);
}
