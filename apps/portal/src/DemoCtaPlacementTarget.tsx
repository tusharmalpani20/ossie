import { useEffect, useLayoutEffect, useId, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Button } from '@ossie/ui/components/button';
import { Move, MoveDownRight } from 'lucide-react';
import type { DemoCtaRect } from '@ossie/shared';
import type { ImageBounds } from './demo-guide-position';
import { DemoCtaRectGesture, demoCtaHandlePositions, nudgeDemoCtaRect, type DemoCtaRectMode } from './demo-cta-rectangle';
import './demo-cta-placement-target.css';
export type DemoCtaPlacementTargetProps = {
    controls?: ReactNode;
    rect: DemoCtaRect;
    onRect: (rect: DemoCtaRect) => void;
    onCommit?: (rect: DemoCtaRect) => void;
    onGesture?: (active: boolean) => void;
    surface?: boolean;
    autoFocus?: boolean;
    onReview: () => void;
    onCancel: () => void;
    bounds: () => ImageBounds | null;
    resetKey: string | number;
    disabled?: boolean;
    kind?: "CTA" | "Highlight" | "Text note";
};
/** Exact source outline and specialized accessible handles for a local proposal. */
export function DemoCtaPlacementTarget(props: DemoCtaPlacementTargetProps) {
    const help = useId(), current = useRef(props);
    current.current = props;
    const gesture = useRef<{
        change: DemoCtaRectGesture;
        pointerId: number;
        target: HTMLButtonElement;
    } | null>(null);
    function cancelGesture() {
        const active = gesture.current;
        if (!active)
            return false;
        gesture.current = null;
        current.current.onRect(active.change.cancel());
        current.current.onGesture?.(false);
        if (active.target.hasPointerCapture(active.pointerId))
            active.target.releasePointerCapture(active.pointerId);
        return true;
    }
    useLayoutEffect(() => { cancelGesture(); }, [props.resetKey, props.disabled]);
    useEffect(() => {
        const changed = () => cancelGesture();
        window.addEventListener("resize", changed); window.addEventListener("scroll", changed, true);
        return () => { cancelGesture(); window.removeEventListener("resize", changed); window.removeEventListener("scroll", changed, true); };
    }, []);
    function begin(event: PointerEvent<HTMLButtonElement>, mode: DemoCtaRectMode) {
        if (current.current.disabled || event.button !== 0 || gesture.current)
            return;
        const bounds = current.current.bounds();
        if (!bounds)
            return;
        try {
            const change = new DemoCtaRectGesture(current.current.rect, mode, bounds, { x: event.clientX, y: event.clientY });
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.focus();
            event.currentTarget.setPointerCapture(event.pointerId);
            gesture.current = { change, pointerId: event.pointerId, target: event.currentTarget };
            current.current.onGesture?.(true);
        }
        catch { /* A missing or resized image cannot start a source gesture. */ }
    }
    function update(event: PointerEvent<HTMLButtonElement>, finish = false) {
        const active = gesture.current;
        if (!active || active.pointerId !== event.pointerId || active.target !== event.currentTarget)
            return;
        if (current.current.disabled) {
            cancelGesture();
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        try {
            current.current.onRect(active.change.update({ x: event.clientX, y: event.clientY }));
        }
        catch {
            cancelGesture();
            return;
        }
        if (finish) {
            const rect = active.change.update({ x: event.clientX, y: event.clientY });
            gesture.current = null;
            current.current.onGesture?.(false);
            if (JSON.stringify(rect) !== JSON.stringify(active.change.cancel())) current.current.onCommit?.(rect);
            if (active.target.hasPointerCapture(event.pointerId))
                active.target.releasePointerCapture(event.pointerId);
        }
    }
    function key(event: KeyboardEvent<HTMLButtonElement>, mode: DemoCtaRectMode) {
        if (current.current.disabled)
            return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (!cancelGesture())
                current.current.onCancel();
            return;
        }
        if (gesture.current)
            return;
        const next = nudgeDemoCtaRect(current.current.rect, mode, event.key, event.shiftKey);
        if (next) {
            event.preventDefault();
            event.stopPropagation();
            current.current.onRect(next);
            current.current.onCommit?.(next);
        }
        else if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            current.current.onReview();
        }
    }
    const { rect, kind = "CTA" } = props;
    const bounds = props.bounds(), fitted = bounds ? demoCtaHandlePositions(rect, bounds) : null;
    const handle = (mode: DemoCtaRectMode, x: number, y: number) => <Button variant="noShadow" size="icon" type="button" autoFocus={props.autoFocus !== false && mode === 'move'} disabled={props.disabled} className={`demo-cta-placement-handle demo-cta-placement-${mode}`} aria-label={mode === 'move' ? `Move proposed ${kind} rectangle` : `Resize proposed ${kind} rectangle from bottom right`} aria-describedby={help} style={fitted ? { left: `${fitted[mode].x * 100}%`, top: `${fitted[mode].y * 100}%` } : { left: `${x * 100}%`, top: `${y * 100}%`, transform: `translate(-${x * 100}%, -${y * 100}%)` }} onPointerDown={event => begin(event, mode)} onPointerMove={event => update(event)} onPointerUp={event => update(event, true)} onPointerCancel={event => { if (gesture.current?.pointerId === event.pointerId)
        cancelGesture(); }} onLostPointerCapture={event => { if (gesture.current?.pointerId === event.pointerId)
        cancelGesture(); }} onKeyDown={event => key(event, mode)}>
        {mode === 'move' ? <Move aria-hidden="true" /> : <MoveDownRight aria-hidden="true" />}
    </Button>;
    return <div className="demo-cta-placement-target" role="group" aria-label={`Proposed ${kind} rectangle`}>
        {props.surface !== false ? <Button variant="noShadow" type="button" tabIndex={-1} disabled={props.disabled}
            className="demo-cta-placement-outline demo-highlight-placement-surface" aria-label={`Drag ${kind} area`} aria-describedby={help}
            style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%` }}
            onClick={event => event.stopPropagation()} onDoubleClick={props.onReview}
            onPointerDown={event => begin(event, 'move')} onPointerMove={event => update(event)} onPointerUp={event => update(event, true)}
            onPointerCancel={event => { if (gesture.current?.pointerId === event.pointerId) cancelGesture(); }}
            onLostPointerCapture={event => { if (gesture.current?.pointerId === event.pointerId) cancelGesture(); }}
            onKeyDown={event => key(event, 'move')} />
            : <div className="demo-cta-placement-outline" aria-hidden="true" style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%` }}/>}
        {props.controls && <div className="demo-rectangle-controls" role="toolbar" aria-label={`${kind} controls`}
            style={{ left: `clamp(0px, ${rect.x * 100}%, max(0px, 100% - 112px))`, top: `clamp(0px, calc(${rect.y * 100}% - 60px), max(0px, 100% - 52px))` }}
            onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()} onDoubleClick={props.onReview}>{props.controls}</div>}
        {handle('move', rect.x, rect.y)}{handle('resize', rect.x + rect.width, rect.y + rect.height)}
        <span className="sr-only" id={help}>Move or resize with Arrow keys by 1%; Shift plus Arrow keys by 0.1%. Resize keeps the top left fixed, with a 1% local minimum where source space allows. Enter reviews. Escape cancels an active gesture, or cancels placement when no gesture is active.</span>
    </div>;
}
