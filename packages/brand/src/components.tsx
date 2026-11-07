import { useEffect, useLayoutEffect, useRef, useState, type ImgHTMLAttributes, type RefObject } from 'react';
import { brandThemes, getBrandAsset, type BrandTheme, type BrandState, type BrandDirection } from './index';

function resolveTheme(element: Element | null): BrandTheme {
  const candidate = element?.closest('[data-ossie-theme]')?.getAttribute('data-ossie-theme');
  return brandThemes.includes(candidate as BrandTheme) ? candidate as BrandTheme : 'ossie-pop';
}

/** Read the nearest DOM scope, including reader portals and nested appearance previews. */
function useBrandTheme(ref: RefObject<HTMLElement | null>, explicit?: BrandTheme) {
  const [inherited, setInherited] = useState<BrandTheme>('ossie-pop');
  useLayoutEffect(() => {
    if (explicit) return;
    const update = () => setInherited(resolveTheme(ref.current));
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-ossie-theme'] });
    return () => observer.disconnect();
  }, [explicit, ref]);
  return explicit ?? inherited;
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(preference.matches);
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);
  return reduced;
}

type ImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> & {
  theme?: BrandTheme;
  direction?: BrandDirection;
  /** Omit for decorative artwork next to an existing text label. */
  label?: string;
  size?: number | string;
};

export function OssieIcon({ theme, direction, label, size, style, ...props }: ImageProps) {
  const ref = useRef<HTMLImageElement>(null);
  const current = useBrandTheme(ref, theme);
  return <img {...props} ref={ref} data-ossie-brand={current} src={getBrandAsset({ theme: current, direction, kind: 'app-icon' })}
    alt={label ?? ''} aria-hidden={label ? undefined : true} width={40} height={40}
    style={{ display: 'inline-block', ...(size === undefined ? {} : { width: size, height: size }), ...style }} />;
}

export function OssieMascot({ theme, direction, label, size = 160, state = 'curious', animated = false, style, ...props }: ImageProps & {
  state?: BrandState; animated?: boolean;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const current = useBrandTheme(ref, theme);
  const reduced = useReducedMotion();
  return <img {...props} ref={ref} data-ossie-brand={current} data-ossie-state={state}
    data-ossie-animated={animated && !reduced}
    src={getBrandAsset({ theme: current, direction, kind: 'state', state, animated: animated && !reduced })}
    alt={label ?? ''} aria-hidden={label ? undefined : true} width={560} height={600}
    style={{ display: 'inline-block', width: size, height: 'auto', ...style }} />;
}

// Later-mounted reader headers temporarily own the tab icon; closing restores
// the still-mounted workspace owner rather than leaving its publication color.
const faviconOwners = new Map<symbol, { theme: BrandTheme; direction?: BrandDirection }>();
function updateFavicon() {
  const { theme, direction } = [...faviconOwners.values()].at(-1) ?? { theme: 'ossie-pop' as const };
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.append(link);
  }
  link.type = 'image/svg+xml';
  link.href = getBrandAsset({ theme, direction, kind: 'favicon' });
}

export function BrandFavicon({ theme, direction }: { theme?: BrandTheme; direction?: BrandDirection }) {
  const ref = useRef<HTMLSpanElement>(null);
  const owner = useRef(Symbol('brand-favicon'));
  const current = useBrandTheme(ref, theme);
  useLayoutEffect(() => {
    faviconOwners.set(owner.current, { theme: current, direction });
    updateFavicon();
  }, [current, direction]);
  useLayoutEffect(() => {
    const key = owner.current;
    return () => { faviconOwners.delete(key); updateFavicon(); };
  }, []);
  return <span ref={ref} hidden aria-hidden="true" />;
}
