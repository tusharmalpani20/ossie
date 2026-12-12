import { useLayoutEffect, useRef, useState } from "react";
import { Copy, Crop, Ellipsis, EyeOff, Image, Move, Trash2 } from "lucide-react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Menu, MenuContent, MenuGroup, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@ossie/ui/components/menu";

type Target = { id: string; title: string };
type Action = () => boolean;

/** Selected-unit operations use the same reviewed flows as the editor toolbar. */
export function DemoStageActionsMenu({ screen, chapter, screenshot, unavailable, insertionDisabled, orderingDisabled,
  onReplace, onRedact, onCrop, onClearCrop, cropped, onDuplicate, onMoveScreen, onDeleteScreen, onMoveChapter, onDeleteChapter }: {
  screen: Target | null; chapter: Target | null; screenshot: boolean;
  unavailable: boolean; insertionDisabled: boolean; orderingDisabled: boolean;
  cropped?:boolean; onCrop:Action; onClearCrop:Action;
  onReplace: Action; onRedact?: Action; onDuplicate: Action; onMoveScreen: Action; onDeleteScreen: Action;
  onMoveChapter: Action; onDeleteChapter: Action;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null), handingOff = useRef(false);
  useLayoutEffect(() => {
    if (unavailable) { handingOff.current = true; setOpen(false); }
  }, [unavailable]);
  function choose(disabled: boolean, action: Action) {
    if (!unavailable && !disabled) handingOff.current = action();
  }
  if (!screen && !chapter) return null;
  const label = screen ? "Screen actions" : "Chapter actions";
  return <>
    {screen && <>
      {screenshot && <IconButton className="demo-stage-wide-action" label="Replace screenshot" variant="neutral" disabled={unavailable || insertionDisabled} onClick={() => choose(insertionDisabled, onReplace)}><Image aria-hidden="true" /></IconButton>}
      {screenshot && <IconButton className="demo-stage-wide-action" label="Crop screenshot" variant="neutral" disabled={unavailable || insertionDisabled} onClick={() => choose(insertionDisabled, onCrop)}><Crop aria-hidden="true" /></IconButton>}
      {screenshot && onRedact && <IconButton className="demo-stage-wide-action" label="Redact screenshot" variant="neutral" disabled={unavailable || insertionDisabled} onClick={() => choose(insertionDisabled, onRedact)}><EyeOff aria-hidden="true" /></IconButton>}
      <IconButton className="demo-stage-wide-action" label="Duplicate Screen" variant="neutral" disabled={unavailable || insertionDisabled} onClick={() => choose(insertionDisabled, onDuplicate)}><Copy aria-hidden="true" /></IconButton>
    </>}
    <Menu open={open && !unavailable} onOpenChange={value => {
    if (value) handingOff.current = false;
    setOpen(value && !unavailable);
  }}>
    <MenuTrigger ref={trigger} disabled={unavailable} render={<IconButton variant="neutral" label={label} />} aria-label={label}
      data-demo-screen-actions={screen ? true : undefined}>
      <Ellipsis aria-hidden="true" />
    </MenuTrigger>
    <MenuContent aria-label={label} align="end" finalFocus={() => unavailable || handingOff.current ? false : trigger.current}>
      {screen && <MenuGroup><MenuLabel>Screen · {screen.title}</MenuLabel>
        <div className="demo-stage-narrow-actions">
          {screenshot && <MenuItem disabled={insertionDisabled} onClick={() => choose(insertionDisabled, onReplace)}><Image aria-hidden="true" />Replace screenshot</MenuItem>}
          {screenshot && <MenuItem disabled={insertionDisabled} onClick={() => choose(insertionDisabled, onCrop)}><Crop aria-hidden="true" />Crop screenshot</MenuItem>}
          {screenshot && onRedact && <MenuItem disabled={insertionDisabled} onClick={() => choose(insertionDisabled, onRedact)}><EyeOff aria-hidden="true" />Redact screenshot</MenuItem>}
          <MenuItem disabled={insertionDisabled} onClick={() => choose(insertionDisabled, onDuplicate)}><Copy aria-hidden="true" />Duplicate Screen</MenuItem>
        </div>
        {screenshot && cropped && <MenuItem disabled={insertionDisabled} onClick={() => choose(insertionDisabled,onClearCrop)}><Crop aria-hidden="true"/>Clear crop</MenuItem>}
        <MenuItem disabled={orderingDisabled} onClick={() => choose(orderingDisabled, onMoveScreen)}><Move aria-hidden="true" />Move Screen</MenuItem>
      </MenuGroup>}
      {chapter && <>{screen && <MenuSeparator />}<MenuGroup><MenuLabel>Chapter · {chapter.title}</MenuLabel>
        <MenuItem disabled={orderingDisabled} onClick={() => choose(orderingDisabled, onMoveChapter)}><Move aria-hidden="true" />Move Chapter</MenuItem>
      </MenuGroup></>}
      <MenuSeparator />
      {screen && <MenuItem variant="danger" disabled={insertionDisabled} onClick={() => choose(insertionDisabled, onDeleteScreen)}><Trash2 aria-hidden="true" />Delete Screen</MenuItem>}
      {chapter && <MenuItem variant="danger" disabled={insertionDisabled} onClick={() => choose(insertionDisabled, onDeleteChapter)}><Trash2 aria-hidden="true" />Delete Chapter</MenuItem>}
    </MenuContent>
  </Menu></>;
}
