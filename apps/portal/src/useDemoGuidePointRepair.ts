import { useEffect, useRef, useState } from 'react';
import type { DemoScreenshotScreen } from '@ossie/shared';
import type { DraftGuidePointReview } from './draft-guide-point-actions';
import type { GuidePoint } from './demo-guide-position';

type Props = {
  scope: string; guideId: string | null; screen: DemoScreenshotScreen | null; disabled: boolean;
  review: (id: string) => DraftGuidePointReview | null;
  apply: (id: string, review: DraftGuidePointReview, point: GuidePoint) => boolean;
  boundary: () => void; onOpenChange: (open: boolean) => void;
};
type Pick = { scope: string; screenId: string; review: DraftGuidePointReview; point: GuidePoint };

/** Reposition a retained target, including one excluded by the saved crop. */
export function useDemoGuidePointRepair(props: Props) {
  const latest = useRef(props); latest.current = props;
  const picked = useRef<Pick | null>(null);
  const [active, setActive] = useState(false), [point, setPoint] = useState<GuidePoint>({ x: .5, y: .5 });
  const [error, setError] = useState('');
  useEffect(() => {
    const pick = picked.current;
    if (pick && (props.scope !== pick.scope || props.guideId !== pick.review.guideId || props.screen?.id !== pick.screenId || props.disabled)) {
      picked.current = null; setActive(false); setError('The Guide changed or editing became unavailable. Choose its position again.');
    }
  }, [props.scope, props.guideId, props.screen?.id, props.disabled]);
  function begin() {
    const now = latest.current, review = now.guideId ? now.review(now.guideId) : null;
    if (now.disabled || !now.screen || !review) { setError('The Guide position is temporarily unavailable.'); return; }
    const crop = now.screen.crop ?? { x: 0, y: 0, width: 1, height: 1 };
    const within = review.point.x >= crop.x && review.point.x <= crop.x + crop.width && review.point.y >= crop.y && review.point.y <= crop.y + crop.height;
    const start = within ? { ...review.point } : { x: crop.x + crop.width / 2, y: crop.y + crop.height / 2 };
    now.boundary(); picked.current = { scope: now.scope, screenId: now.screen.id, review, point: start };
    setPoint(start); setError(''); setActive(true); now.onOpenChange(false);
    const pick = picked.current;
    requestAnimationFrame(() => {
      const animations = document.getAnimations().filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity);
      void Promise.all(animations.map(animation => animation.finished.catch(() => {}))).then(() => {
        if (picked.current === pick) document.querySelector<HTMLElement>('[aria-label="Choose new Guide position"]')?.focus();
      });
    });
  }
  function move(value: GuidePoint) {
    if (!picked.current) return;
    picked.current.point = { ...value }; setPoint(value);
  }
  function finish(save: boolean) {
    const pick = picked.current, now = latest.current;
    if (!pick) return;
    picked.current = null; setActive(false);
    if (save) {
      const crop = now.screen?.crop ?? { x: 0, y: 0, width: 1, height: 1 }, value = pick.point;
      const valid = Number.isFinite(value.x) && Number.isFinite(value.y) && value.x >= crop.x && value.x <= crop.x + crop.width && value.y >= crop.y && value.y <= crop.y + crop.height;
      try {
        if (now.disabled || now.scope !== pick.scope || now.guideId !== pick.review.guideId || now.screen?.id !== pick.screenId || !valid || !now.apply(pick.review.guideId, pick.review, value))
          throw Error('The Guide or screenshot changed. Choose its position again.');
        setError('');
      } catch (reason) { setError(reason instanceof Error ? reason.message : 'The position could not be saved.'); }
    }
    now.onOpenChange(true);
    requestAnimationFrame(() => { if (latest.current.scope === pick.scope && latest.current.guideId === pick.review.guideId) document.getElementById('demo-guide-point-repair')?.focus(); });
  }
  return { active, point, error, begin, move, commit: () => finish(true), cancel: () => finish(false) };
}
