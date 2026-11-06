import { useEffect, useRef, useState } from "react";
import type { DraftGuidePointReview } from "./draft-guide-point-actions";
import { dragGuidePoint, moveGuidePoint, parseGuidePercent, formatGuidePercent, type GuidePoint, type ImageBounds, type SourceViewport } from "./demo-guide-position";

type Props = {
  guideId: string | null;
  generation: number;
  disabled: boolean;
  review: (id: string) => DraftGuidePointReview | null;
  apply: (id: string, review: DraftGuidePointReview, point: GuidePoint) => boolean;
  select: (id: string) => void;
};
type Drag = { id: string; review: DraftGuidePointReview; start: GuidePoint; bounds: ImageBounds; point: GuidePoint; viewport?: SourceViewport };
const sameReview = (a: DraftGuidePointReview, b: DraftGuidePointReview | null) => JSON.stringify(a) === JSON.stringify(b);

/** Local previews are proposals; only release/Apply enters native collaboration. */
export function useDemoGuidePosition(props: Props) {
  const current = useRef(props);
  current.current = props;
  const drag = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<GuidePoint | null>(null);
  const [fields, setFields] = useState<{ x: string; y: string } | null>(null);
  const reviewed = useRef<DraftGuidePointReview | null>(null);
  const fieldOriginal = useRef<GuidePoint | null>(null);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [invalid, setInvalid] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const previous = useRef({ id: props.guideId, generation: props.generation });

  useEffect(() => {
    const changedBounds = () => {
      const gesture = drag.current;
      if (!gesture) return;
      drag.current = null; setPreview(null);
      // Selecting a Guide may reveal fields and scroll the page. Only an actual
      // position adjustment needs a cancelled-drag warning.
      if (gesture.point.x !== gesture.review.point.x || gesture.point.y !== gesture.review.point.y)
        setError("The screenshot moved or resized. Start the drag again.");
    };
    window.addEventListener("resize", changedBounds);
    window.addEventListener("scroll", changedBounds, true);
    return () => { window.removeEventListener("resize", changedBounds); window.removeEventListener("scroll", changedBounds, true); };
  }, []);

  useEffect(() => {
    const changed = previous.current.id !== props.guideId || previous.current.generation !== props.generation;
    previous.current = { id: props.guideId, generation: props.generation };
    if (changed) {
      reviewed.current = null; fieldOriginal.current = null; setFields(null); setError(""); setStale(false); setInvalid({ x: false, y: false });
      if (drag.current?.id !== props.guideId || drag.current.review.generation !== props.generation) {
        drag.current = null; setPreview(null);
      }
    }
    const gesture = drag.current;
    if (gesture && (props.disabled || !sameReview(gesture.review, props.review(gesture.id)))) {
      drag.current = null; setPreview(null);
      setError("The Guide position changed or editing became unavailable. The drag was cancelled.");
    }
    if (fields && reviewed.current && !stale && !sameReview(reviewed.current, props.review(reviewed.current.guideId))) {
      setStale(true); setPreview(null);
      setError("The Guide position changed. Review the current position before applying your proposal.");
    }
  });

  function commit(id: string, review: DraftGuidePointReview, point: GuidePoint) {
    try {
      if (!current.current.apply(id, review, point)) throw new Error("Editing is temporarily unavailable.");
      setError(""); setStale(false); setPreview(null); return true;
    } catch (reason) {
      setPreview(null); setError(reason instanceof Error ? reason.message : "The position could not be applied.");
      return false;
    }
  }
  function begin(id: string, bounds: ImageBounds, start: GuidePoint, viewport?: SourceViewport) {
    if (current.current.disabled || fields) return false;
    const review = current.current.review(id);
    if (!review) return false;
    current.current.select(id);
    drag.current = { id, review, start, bounds, point: review.point, viewport: viewport ? {...viewport} : undefined };
    setError(""); setPreview(review.point); return true;
  }
  function move(pointer: GuidePoint) {
    const gesture = drag.current;
    if (!gesture) return;
    gesture.point = dragGuidePoint(gesture.bounds, gesture.review.point, gesture.start, pointer);
    // Bounds are the original image plane: clamp afterward, without projecting twice.
    if (gesture.viewport) gesture.point = {
      x: Math.min(gesture.viewport.x + gesture.viewport.width, Math.max(gesture.viewport.x, gesture.point.x)),
      y: Math.min(gesture.viewport.y + gesture.viewport.height, Math.max(gesture.viewport.y, gesture.point.y)),
    };
    setPreview(gesture.point);
  }
  function end(pointer: GuidePoint) {
    move(pointer);
    const gesture = drag.current;
    drag.current = null;
    if (gesture) commit(gesture.id, gesture.review, gesture.point);
  }
  function cancelDrag() {
    if (!drag.current) return;
    drag.current = null; setPreview(null);
  }
  function cancel() {
    drag.current = null; setPreview(null);
  }
  function key(id: string, key: string, precise: boolean, viewport?: SourceViewport) {
    if (key === "Escape" && drag.current) { cancel(); return true; }
    if (current.current.disabled || fields || drag.current) return false;
    const review = current.current.review(id);
    if (!review) return false;
    const point = moveGuidePoint(review.point, key, precise, viewport);
    if (!point) return false;
    current.current.select(id); commit(id, review, point); return true;
  }
  function edit(field: "x" | "y", value: string) {
    const id = current.current.guideId;
    if (!id) return;
    const review = reviewed.current ?? current.current.review(id);
    if (!review) { setError("Editing is temporarily unavailable. Try again after the current Draft action."); return; }
    reviewed.current = review;
    // A fresh peer review updates the commit fence, not the retained proposal's
    // display baseline. Preserve unchanged axes even after Review current.
    const original = fieldOriginal.current ?? { ...review.point };
    fieldOriginal.current = original;
    const proposal = { ...(fields ?? { x: formatGuidePercent(review.point.x), y: formatGuidePercent(review.point.y) }), [field]: value };
    setFields(proposal); setInvalid(previous => ({ ...previous, [field]: false }));
    const x = parseGuidePercent(proposal.x, original.x), y = parseGuidePercent(proposal.y, original.y);
    setPreview(!stale && x !== null && y !== null ? { x, y } : null);
    if (!stale) setError("");
  }
  function applyFields() {
    const review = reviewed.current;
    if (!review || !fields || stale) return false;
    const original = fieldOriginal.current ?? review.point;
    const x = parseGuidePercent(fields.x, original.x), y = parseGuidePercent(fields.y, original.y);
    setInvalid({ x: x === null, y: y === null });
    if (x === null || y === null) { setError("Enter a percentage from 0 to 100 for each coordinate."); return false; }
    if (!commit(review.guideId, review, { x, y })) { setStale(true); return false; }
    reviewed.current = null; fieldOriginal.current = null; setFields(null); return true;
  }
  function reviewCurrent() {
    const id = current.current.guideId, review = id ? current.current.review(id) : null;
    if (!review) return;
    reviewed.current = review; setStale(false); setError("");
    const original = fieldOriginal.current ?? review.point;
    const x = fields ? parseGuidePercent(fields.x, original.x) : null, y = fields ? parseGuidePercent(fields.y, original.y) : null;
    setPreview(x !== null && y !== null ? { x, y } : null);
  }
  function cancelFields() {
    reviewed.current = null; fieldOriginal.current = null; setFields(null); setInvalid({ x: false, y: false });
    setStale(false); setError(""); setPreview(null);
  }
  return { preview, fields, error, invalid, stale, dirty: !!fields || !!drag.current,
    begin, move, end, cancel, cancelDrag, key, edit, applyFields, reviewCurrent, cancelFields };
}
