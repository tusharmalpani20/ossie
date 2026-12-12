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
    const navigation = element.closest('.workspace-shell')?.querySelector<HTMLElement>('.workspace-header');
    const desktop = window.matchMedia('(min-width: 1050px)');
    const update = () => {
      if (owner !== current) return;
      // Stack below the shell's sticky navigation, including font/zoom resizing.
      const navigationTop = navigation && ['sticky', 'fixed'].includes(getComputedStyle(navigation).position)
        ? Math.ceil(navigation.getBoundingClientRect().height) : 0;
      element.style.setProperty('--draft-editor-sticky-top', `${navigationTop}px`);
      const height = getComputedStyle(element).position === 'sticky' ? navigationTop + Math.ceil(element.getBoundingClientRect().height) + 16 : 0;
      root.style.setProperty(property, `${height}px`);
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    if (navigation) observer.observe(navigation);
    desktop.addEventListener('change', update);
    update();
    return () => {
      observer.disconnect();
      element.style.removeProperty('--draft-editor-sticky-top');
      desktop.removeEventListener('change', update);
      if (owner !== current) return;
      owner = null;
      if (current.original.value) root.style.setProperty(property, current.original.value, current.original.priority);
      else root.style.removeProperty(property);
    };
  }, [header]);
}
