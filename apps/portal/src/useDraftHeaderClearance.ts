import { useLayoutEffect, type RefObject } from 'react';

const property = '--draft-editor-top-clearance';
type Owner = { original: { value: string; priority: string } };
let owner: Owner | null = null;

/** A retired header cannot change the next editor's viewport clearance. */
export function useDraftHeaderClearance(header: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = header.current;
    if (!element) return;
    const root = document.documentElement;
    const current: Owner = {
      // Preserve the original value even if a new header takes ownership before
      // the previous component's cleanup has run.
      original: owner?.original ?? {
        value: root.style.getPropertyValue(property),
        priority: root.style.getPropertyPriority(property),
      },
    };
    owner = current;
    const desktop = window.matchMedia('(min-width: 1050px)');
    const update = () => {
      if (owner !== current) return;
      const height = desktop.matches ? Math.ceil(element.getBoundingClientRect().height) + 16 : 0;
      root.style.setProperty(property, `${height}px`);
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    desktop.addEventListener('change', update);
    update();
    return () => {
      observer.disconnect();
      desktop.removeEventListener('change', update);
      if (owner !== current) return;
      owner = null;
      if (current.original.value) root.style.setProperty(property, current.original.value, current.original.priority);
      else root.style.removeProperty(property);
    };
  }, [header]);
}
