import type { DemoOverlayDragHandlers } from "./useDemoOverlayDrag";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowRight, Check, ExternalLink, Settings2 } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { DemoCta, DocumentCrop } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { compactCtaBounds, croppedCtaLabel, fitDemoCtaButton } from "./demo-cta-layout";
import "./demo-cta-button.css";

const fullImage = { x: 0, y: 0, width: 1, height: 1 };

/** Source rectangle stays intact; only the rendered button fits the current stage. */
export function DemoCtaButton({ cta, crop, disabled, selected, onSelect, onInspect, onEditPosition, onActivate, externalUrl, drag }: {
  drag?: DemoOverlayDragHandlers;
  crop?: DocumentCrop;
  cta: DemoCta; disabled?: boolean; selected?: boolean;
  onSelect?: () => void; onInspect?: () => void; onEditPosition?: () => void; onActivate?: () => void; externalUrl?: string | null;
}) {
  const visibleArea = crop ?? (onActivate ? fullImage : undefined);
  const CompactIcon = externalUrl ? ExternalLink : cta.destination.type === "finish" ? Check : ArrowRight;
  const anchor=useRef<HTMLDivElement>(null),label=useRef<HTMLSpanElement>(null);
  const [fit,setFit]=useState<(ReturnType<typeof fitDemoCtaButton> & { label?: ReturnType<typeof croppedCtaLabel> })|null>(null);
  useLayoutEffect(()=>{
    const stage=anchor.current?.parentElement,button=anchor.current?.firstElementChild,copy=label.current;
    if(!stage||!button||!copy)return;
    const measure=()=>{const bounds=stage.getBoundingClientRect(),css=getComputedStyle(button);
      if(!bounds.width||!bounds.height)return;
      const padding=Number.parseFloat(css.paddingTop)+Number.parseFloat(css.paddingBottom)+Number.parseFloat(css.borderTopWidth)+Number.parseFloat(css.borderBottomWidth);
      // A hidden clone inherits the real label font, shaping and spacing. Measure
      // unwrapped text rather than estimating characters or using its fitted width.
      const probe=copy.cloneNode(true) as HTMLSpanElement;
      probe.setAttribute("aria-hidden","true");
      Object.assign(probe.style,{position:"absolute",visibility:"hidden",pointerEvents:"none",whiteSpace:"nowrap",width:"max-content",maxWidth:"none"});
      button.appendChild(probe);
      let intrinsic: DOMRect;
      try { intrinsic=probe.getBoundingClientRect(); }
      finally { probe.remove(); }
      const horizontalPadding=Number.parseFloat(css.paddingLeft)+Number.parseFloat(css.paddingRight)+Number.parseFloat(css.borderLeftWidth)+Number.parseFloat(css.borderRightWidth);
      // A hidden label in an icon-sized control wraps differently. Measure
      // cropped playback from the independent probe, even after a resize.
      const buttonFit = fitDemoCtaButton(cta.rect, bounds.width, bounds.height,
        (visibleArea ? intrinsic.height : copy.scrollHeight) + padding, intrinsic.width + horizontalPadding);
      const label = visibleArea && croppedCtaLabel(buttonFit, visibleArea, bounds.width, bounds.height,
        intrinsic.width + 4, intrinsic.height + 4, cta.rect.width * bounds.width);
      const compact = visibleArea && label?.tooSmall ? compactCtaBounds(cta.rect, visibleArea, bounds.width, bounds.height) : undefined;
      const next = { ...buttonFit, ...compact, label };
      setFit(previous=>JSON.stringify(previous)===JSON.stringify(next)?previous:next);
    };
    const observer=new ResizeObserver(measure);observer.observe(stage);observer.observe(copy);measure();
    document.fonts.addEventListener("loadingdone",measure);
    return()=>{observer.disconnect();document.fonts.removeEventListener("loadingdone",measure);};
  },[cta.rect.x,cta.rect.y,cta.rect.width,cta.rect.height,cta.title,visibleArea]);
  const geometry=fit?{left:`${fit.left}px`,top:`${fit.top}px`,width:`${fit.width}px`,height:`${fit.height}px`}
    :{left:`${cta.rect.x*100}%`,top:`${cta.rect.y*100}%`,width:`max(44px, ${cta.rect.width*100}%)`,minHeight:"44px"};
  // Playback and external links retain activation even if an editor callback is supplied.
  const editPosition = onSelect && !onActivate && !externalUrl ? onEditPosition : undefined;
  return <div ref={anchor} className="demo-cta-anchor" style={geometry}
    data-label-clipped={(selected && fit?.label?.tooSmall) || undefined}>
    <Button className="demo-cta-button" variant={cta.style === "neutral" ? "neutral" : "default"}
      disabled={disabled} aria-label={cta.accessibleText} aria-pressed={onActivate || externalUrl ? undefined : selected}
      aria-describedby={fit?.overflow?`demo-cta-overflow-${cta.id}`:undefined}
      data-demo-overlay-id={onSelect && !onActivate && !externalUrl ? cta.id : undefined} {...(!onActivate && !externalUrl ? drag : undefined)}
      onFocus={onSelect} onClick={externalUrl ? onSelect : onActivate ?? (editPosition ? onSelect : onInspect ?? onSelect)}
      onDoubleClick={() => { if (!disabled && !onActivate && !externalUrl) (onInspect ?? editPosition)?.(); }}
      onKeyDown={event => {
        drag?.onKeyDown?.(event); if (event.defaultPrevented) return;
        if (event.key === "F2" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !disabled && editPosition) {
          event.preventDefault(); (onInspect ?? editPosition)();
        }
      }}
      {...(externalUrl ? { nativeButton: false, render: <a href={disabled ? undefined : externalUrl}
        target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" /> } : {})}>
      <span ref={label} style={fit?.label?.tooSmall ? { visibility: "hidden", position: "absolute" } : { translate: fit?.label?.translate }}>{cta.title}</span>
      {fit?.label?.tooSmall && <CompactIcon aria-hidden="true" className="demo-cta-compact" />}
      {externalUrl && <span className="sr-only"> · Opens a new tab</span>}
    </Button>
    {selected && onInspect && !onActivate && !externalUrl && <span className="demo-cta-settings"><IconButton density="compact" label="CTA settings" variant="neutral" disabled={disabled} onClick={onInspect}><Settings2 /></IconButton></span>}
    {fit?.overflow&&<span id={`demo-cta-overflow-${cta.id}`} className="sr-only">Full button label: {cta.title}.</span>}
  </div>;
}
