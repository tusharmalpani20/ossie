import type { AppearanceFontPairId } from '@ossie/shared';
import { appearanceFontPairs } from '@ossie/ui/lib/appearance';

/** Failed CSS-connected FontFaces cannot reload themselves. Keep the old styles
 * active until a fresh copy of the installed application stylesheet is ready. */
export async function retryAppearanceFontStyles(): Promise<boolean> {
  const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
    .filter(link => new URL(link.href).origin === location.origin);
  if (!links.length) return false;
  const results = await Promise.all(links.map(link => new Promise<boolean>(resolve => {
    const fresh = link.cloneNode() as HTMLLinkElement;
    const url = new URL(link.href);
    url.searchParams.set('font-retry', crypto.randomUUID());
    fresh.href = url.href;
    const finish = (success: boolean) => {
      clearTimeout(timeout); fresh.onload = null; fresh.onerror = null;
      if (success) link.remove(); else fresh.remove();
      resolve(success);
    };
    const timeout = setTimeout(() => finish(false), 8000);
    fresh.onload = () => finish(true); fresh.onerror = () => finish(false);
    link.after(fresh);
  })));
  return results.every(Boolean);
}

/** A resolved FontFaceSet.ready can include failures; require the selected faces. */
export async function loadAppearanceFontPair(id: AppearanceFontPairId): Promise<boolean> {
  const pair = appearanceFontPairs[id];
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const loaded = Promise.all([
      document.fonts.load(`700 16px "${pair.display.family}"`, 'Appearance Aa'),
      document.fonts.load(`400 16px "${pair.body.family}"`, 'Appearance Aa'),
    ]).then(groups => groups.every((faces, index) => faces.length > 0 && faces.every(face =>
      face.status === 'loaded' && face.family.replace(/^["']|["']$/g, '') === (index === 0 ? pair.display.family : pair.body.family))));
    return await Promise.race([loaded, new Promise<boolean>(resolve => { timeout = setTimeout(() => resolve(false), 8000); })]);
  } catch { return false; }
  finally { clearTimeout(timeout); }
}
