import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";
import { redactionPixelBounds } from "@ossie/shared";
import "../../styles/crop-stage.css";
import { beginCropGesture, updateCropGesture, resizeCropCorner, cropHandlePositions, type CropCorner, type CropGesture } from "../../lib/crop-geometry";
import { AnnotationOverlay } from "./annotation-overlay";
import { adjustRectangle, annotationImageMatchesSource } from "../../lib/annotation-geometry";
export function CropStage({ src, altText, annotations, crop, source, previewDimensions, disabled, onBegin, onChange, onCommit, onCancel, onFailed, onLoaded, regionName = "crop", opaqueRedaction = false }: {
    regionName?: string;
    opaqueRedaction?: boolean;
    onLoaded?: () => void;
    src: string;
    altText: string;
    annotations: readonly DocumentAnnotation[];
    crop: DocumentCrop | null;
    source: {
        width: number;
        height: number;
    };
    /** Trusted thumbnail dimensions change resolution, never source coordinates. */
    previewDimensions?: {
        width: number;
        height: number;
    };
    disabled: boolean;
    onBegin: () => void;
    onChange: (crop: DocumentCrop | null) => void;
    onCommit: () => void;
    onCancel: () => void;
    onFailed: () => void;
}) {
    const stage = useRef<HTMLDivElement>(null);
    const gesture = useRef<(CropGesture & {
        pointer: number;
    }) | null>(null);
    const [viewport, setViewport] = useState({ width: 0, height: 0 });
    const callbacks = useRef({ onCancel });
    callbacks.current = { onCancel };
    function cancel() {
        const old = gesture.current;
        gesture.current = null;
        if (old) {
            callbacks.current.onCancel();
            if (stage.current?.hasPointerCapture(old.pointer))
                stage.current.releasePointerCapture(old.pointer);
        }
    }
    useEffect(() => {
        if (disabled)
            cancel();
    }, [disabled]);
    useEffect(() => () => cancel(), []);
    useEffect(() => { cancel(); }, [src, source.width, source.height]);
    useEffect(() => {
        const element = stage.current!;
        function measure() {
            const bounds = element.getBoundingClientRect();
            const old = gesture.current;
            if (old && (bounds.width !== old.bounds.width || bounds.height !== old.bounds.height))
                cancel();
            setViewport({ width: bounds.width, height: bounds.height });
        }
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);
    function start(event: PointerEvent<HTMLElement>, kind: "draw" | "move" | CropCorner) {
        if (disabled || event.button !== 0 || gesture.current)
            return;
        event.preventDefault();
        event.stopPropagation();
        onBegin();
        gesture.current = {
            ...beginCropGesture({ x: event.clientX, y: event.clientY }, stage.current!.getBoundingClientRect(), source, src, crop, kind),
            pointer: event.pointerId,
        };
        stage.current!.setPointerCapture(event.pointerId);
        if (kind === "draw" || kind === "move")
            stage.current!.focus({ preventScroll: true });
        else
            event.currentTarget.focus({ preventScroll: true });
    }
    function key(event: React.KeyboardEvent, corner: CropCorner = "se") {
        if (event.key === "Escape" && gesture.current) {
            event.preventDefault();
            event.stopPropagation();
            cancel();
            return;
        }
        if (disabled || !crop || gesture.current)
            return;
        const delta = event.key === "ArrowLeft"
            ? [-1, 0]
            : event.key === "ArrowRight"
                ? [1, 0]
                : event.key === "ArrowUp"
                    ? [0, -1]
                    : event.key === "ArrowDown"
                        ? [0, 1]
                        : null;
        if (!delta)
            return;
        event.preventDefault();
        event.stopPropagation();
        const scale = event.shiftKey ? 10 : 1;
        onBegin();
        onChange(event.altKey
            ? resizeCropCorner(crop, corner, (delta[0]! * scale) / source.width, (delta[1]! * scale) / source.height, { width: 1 / source.width, height: 1 / source.height })
            : adjustRectangle(crop, (delta[0]! * scale) / source.width, (delta[1]! * scale) / source.height));
        onCommit();
    }
    const handles = crop && cropHandlePositions(crop, viewport);
    const coveredPixels = opaqueRedaction && crop ? redactionPixelBounds(crop, source) : null;
    const readOnlyRedaction = opaqueRedaction && disabled;
    return (<div ref={stage} className="crop-stage" role="group" aria-label={readOnlyRedaction ? "Screenshot with covered area" : `Source screenshot ${regionName}. Arrow keys move; Alt and arrows resize.`} tabIndex={readOnlyRedaction ? undefined : 0} style={{ aspectRatio: source.width / source.height }} onKeyDown={(event) => key(event)} onPointerDown={(event) => start(event, "draw")} onPointerMove={(event) => {
            const old = gesture.current;
            if (!old || disabled || old.pointer !== event.pointerId)
                return;
            const next = updateCropGesture(old, { x: event.clientX, y: event.clientY }, stage.current!.getBoundingClientRect(), source, src);
            if (next === undefined)
                cancel();
            else
                onChange(next);
        }} onPointerUp={(event) => {
            if (!gesture.current || gesture.current.pointer !== event.pointerId)
                return;
            const next = updateCropGesture(gesture.current, { x: event.clientX, y: event.clientY }, stage.current!.getBoundingClientRect(), source, src);
            if (next === undefined) {
                cancel();
                return;
            }
            gesture.current = null;
            if (stage.current?.hasPointerCapture(event.pointerId))
                stage.current.releasePointerCapture(event.pointerId);
            onChange(next);
            onCommit();
        }} onLostPointerCapture={cancel} onPointerCancel={cancel}>
      <img src={src} alt={altText} draggable={false} onError={onFailed} onLoad={(event) => {
            if (!annotationImageMatchesSource(source, {
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
            }, previewDimensions))
                onFailed();
            else
                onLoaded?.();
        }}/>
      <AnnotationOverlay annotations={annotations} src={src} onImageError={onFailed}/>
      {coveredPixels && <div className="crop-redaction-fill" aria-hidden="true" style={{
                left: `${coveredPixels.left / source.width * 100}%`,
                top: `${coveredPixels.top / source.height * 100}%`,
                width: `${(coveredPixels.right - coveredPixels.left) / source.width * 100}%`,
                height: `${(coveredPixels.bottom - coveredPixels.top) / source.height * 100}%`,
            }}/>}
      {crop && (!opaqueRedaction || !disabled) && (<div className="crop-selection" style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.width * 100}%`,
                height: `${crop.height * 100}%`,
            }} onPointerDown={(event) => start(event, "move")}>
        </div>)}
      {handles && viewport.width > 0 && (["nw", "ne", "sw", "se"] as const).map((corner) => {
            const position = handles[corner];
            const label = corner === "se"
                ? `Resize ${regionName}. Alt and arrow keys adjust width and height.`
                : `Resize ${regionName} ${corner === "nw" ? "top left" : corner === "ne" ? "top right" : "bottom left"} corner. Alt and arrow keys adjust this corner.`;
            return <button key={corner} type="button" className={`crop-resize crop-resize-${corner}`} aria-label={label} title={label} disabled={disabled} hidden={opaqueRedaction && disabled} style={{ left: position.x - 22, top: position.y - 22 }} onKeyDown={(event) => key(event, corner)} onPointerDown={(event) => start(event, corner)}><span aria-hidden="true" style={{ left: position.cornerX - position.x + 22, top: position.cornerY - position.y + 22 }}/></button>;
        })}
    </div>);
}
