import { useEffect, useRef, type RefObject } from 'react';
import { DocumentStepQualification, documentStepHalfVisible } from './document-step-qualification';

function visibleDocument() {
  return document.visibilityState === 'visible' && (document as Document & { prerendering?: boolean }).prerendering !== true;
}

/** The page (or enclosing preview dialog/iframe) owns scrolling, rather than a reader viewport. */
function visibleClip(element: HTMLElement) {
  const clip = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    const bounds = parent.getBoundingClientRect();
    if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
      clip.left = Math.max(clip.left, bounds.left + parent.clientLeft);
      clip.right = Math.min(clip.right, bounds.left + parent.clientLeft + parent.clientWidth);
    }
    if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
      clip.top = Math.max(clip.top, bounds.top + parent.clientTop);
      clip.bottom = Math.min(clip.bottom, bounds.top + parent.clientTop + parent.clientHeight);
    }
  }
  return clip;
}

/** Keep the existing half-visible, uninterrupted one-second Step qualification in normal page flow. */
export function useDocumentReadingExposure(root: RefObject<HTMLElement | null>, available: boolean, onReached?: (id: string) => void) {
  const qualification = useRef(new DocumentStepQualification());
  const callback = useRef(onReached);
  callback.current = onReached;
  useEffect(() => {
    if (!available || !onReached || !root.current) return;
    const steps = [...root.current.querySelectorAll<HTMLElement>('[data-reader-step]')];
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const reset = () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      qualification.current.reset();
    };
    const check = () => {
      if (!visibleDocument()) { reset(); return; }
      for (const element of steps) {
        const id = element.dataset.readerStep!;
        const enough = documentStepHalfVisible(element.getBoundingClientRect(), visibleClip(element));
        if (qualification.current.sample(id, enough, performance.now())) callback.current?.(id);
        const delay = qualification.current.delay(id, performance.now());
        if (delay === null && timers.has(id)) { clearTimeout(timers.get(id)!); timers.delete(id); }
        if (delay !== null && !timers.has(id)) timers.set(id, setTimeout(() => {
          timers.delete(id);
          // Recheck geometry/visibility at delivery, including an early timer.
          check();
        }, delay));
      }
    };
    const observer = new IntersectionObserver(check, { threshold: Array.from({ length: 21 }, (_, i) => i / 20) });
    steps.forEach(element => observer.observe(element));
    // Capture also sees enclosing dialog scrolling; resize/image loading can change exposure without scrolling.
    window.addEventListener('scroll', check, true);
    window.addEventListener('resize', check);
    document.addEventListener('visibilitychange', check);
    document.addEventListener('prerenderingchange', check);
    check();
    return () => {
      observer.disconnect(); reset();
      window.removeEventListener('scroll', check, true);
      window.removeEventListener('resize', check);
      document.removeEventListener('visibilitychange', check);
      document.removeEventListener('prerenderingchange', check);
    };
  }, [root, available, !!onReached]);
}
