import { annotationKind } from "./AnnotationOverlay";
import type { MarkAdjustment } from "./annotation-geometry";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronsDownUp, ChevronsLeftRight, ChevronsRightLeft, ChevronsUpDown, Locate, Trash2 } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ossie/ui/components/menu";
import { Textarea } from "@ossie/ui/components/textarea";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@ossie/ui/components/select";
import type {
  DocumentAnnotation,
  DocumentAnnotationBaseline,
} from "@ossie/shared";
import type { RefObject } from "react";

const annotationColors = [
  { value: "default", label: "Use theme default" },
  { value: "primary", label: "Use primary color" },
  { value: "highlight", label: "Use highlight color" },
] as const;
const calloutSides = [
  { value: "auto", label: "Place callout automatically", Icon: Locate },
  { value: "top", label: "Place callout above", Icon: ArrowUp },
  { value: "right", label: "Place callout to the right", Icon: ArrowRight },
  { value: "bottom", label: "Place callout below", Icon: ArrowDown },
  { value: "left", label: "Place callout to the left", Icon: ArrowLeft },
] as const;
const directions = [
  ["left", ArrowLeft, -1, 0],
  ["up", ArrowUp, 0, -1],
  ["down", ArrowDown, 0, 1],
  ["right", ArrowRight, 1, 0],
] as const;
const resizeActions = [
  ["Narrower", ChevronsRightLeft, -1, 0],
  ["Wider", ChevronsLeftRight, 1, 0],
  ["Shorter", ChevronsDownUp, 0, -1],
  ["Taller", ChevronsUpDown, 0, 1],
] as const;

export function AnnotationInspector({
  value,
  selected,
  onChange,
  onBegin,
  onCommit,
  onNudge,
  onRemove,
  disabled,
  errors,
  labelRef,
  altRef,
  compact = false,
  outsideCrop = false,
  rowNotes = false,
}: {
  value: DocumentAnnotationBaseline;
  selected: DocumentAnnotation | null;
  onChange: (value: DocumentAnnotationBaseline) => void;
  onBegin: () => void;
  onCommit: () => void;
  onNudge: (dx: number, dy: number, adjustment: MarkAdjustment) => void;
  onRemove: () => void;
  disabled: boolean;
  errors: Record<string, string>;
  labelRef: RefObject<HTMLTextAreaElement | null>;
  altRef: RefObject<HTMLTextAreaElement | null>;
  compact?: boolean;
  outsideCrop?: boolean;
  rowNotes?: boolean;
}) {
  function label(text: string) {
    if (selected)
      onChange({
        ...value,
        annotations: value.annotations.map((mark) =>
          mark.id === selected.id ? { ...mark, label: text } : mark,
        ),
      });
  }
  function changeAppearance(next: DocumentAnnotation) {
    onBegin();
    onChange({ ...value, annotations: value.annotations.map(mark => mark.id === next.id ? next : mark) });
    onCommit();
  }
  const choices = [
    { value: "informative", label: "Informative screenshot" },
    { value: "decorative", label: "Decorative screenshot" },
  ];
  const kind = annotationKind(selected?.type ?? "highlight");
  const title = selected
    ? `${kind} ${value.annotations.findIndex((mark) => mark.id === selected.id) + 1}`
    : "Screenshot details";
  const placement = selected && selected.type !== "blur" ? selected.placement : undefined;
  const currentSide = calloutSides.find(side => side.value === placement) ?? calloutSides[0];
  function place(nextSide: typeof calloutSides[number]["value"]) {
    if (!selected || selected.type === "blur") return;
    const next = { ...selected };
    if (nextSide === "auto") delete next.placement;
    else next.placement = nextSide;
    changeAppearance(next);
  }
  const deleteMark = <IconButton label={`Remove ${kind}`} variant="danger" disabled={disabled} onClick={onRemove}>
    <Trash2 aria-hidden="true" />
  </IconButton>;
  return (
    <aside className={compact ? "annotation-inspector annotation-context-strip" : "workspace-card annotation-inspector"}
      aria-label={compact ? title : undefined}>
      {!compact && <h2>{title}</h2>}
      {compact && outsideCrop && <span>Outside crop</span>}
      {!compact && selected?.type === "blur" && (
        <p className="content-note">
          Blur changes appearance only. The original screenshot still contains
          these pixels.
        </p>
      )}
      {selected && (
        <div className="draft-label-field">
          {!compact && <label htmlFor="annotation-label">{kind} accessible label</label>}
          <Textarea
            ref={labelRef}
            id="annotation-label"
            rows={1}
            placeholder={compact ? "Add a label" : undefined}
            aria-label={compact ? `${kind} label` : undefined}
            value={selected.label}
            maxLength={1000}
            disabled={disabled}
            aria-invalid={!!errors.label}
            aria-describedby={errors.label ? "annotation-label-error" : compact ? undefined : "annotation-label-help"}
            onFocus={onBegin}
            onBlur={onCommit}
            onKeyDown={event => {
              // Keep text undo local while the label is focused.
              if (compact) event.stopPropagation();
            }}
            onChange={(event) => label(event.target.value)}
          />
          {!compact && <small id="annotation-label-help">
            Describe the area this {kind.toLowerCase()} draws attention to.
          </small>}
          {errors.label && (
            <p id="annotation-label-error" className="field-error">
              {errors.label}
            </p>
          )}
        </div>
      )}
      {selected && !outsideCrop && selected.type !== "blur" && (
        <div className="annotation-context-appearance">
          <div role="group" aria-label="Annotation color">
            {annotationColors.map(({ value: color, label }) => {
              const active = color === (selected.color ?? "default");
              return <IconButton key={color} label={label} disabled={disabled} aria-pressed={active}
                density="compact" variant={compact ? "ghost" : active ? "default" : "neutral"} onClick={() => {
                  const next = { ...selected };
                  if (color === "default") delete next.color;
                  else next.color = color;
                  changeAppearance(next);
                }}>
                <span className="annotation-color-swatch" data-annotation-color={color}
                  data-mark={selected.type} aria-hidden="true" />
              </IconButton>;
            })}
          </div>
          {!rowNotes && (compact ? <Menu orientation="horizontal">
            <MenuTrigger disabled={disabled} render={<IconButton label={`Callout placement · ${currentSide.label}`} variant="neutral" />}>
              <currentSide.Icon aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end" side="top" aria-label="Callout placement" className="flex min-w-0">
              {calloutSides.map(({ value, label, Icon }) =>
                <MenuItem key={value} aria-label={label} aria-current={value === currentSide.value}
                  className="min-w-11 justify-center px-2 aria-[current=true]:border-border aria-[current=true]:bg-secondary-background aria-[current=true]:text-foreground"
                  onClick={() => place(value)}>
                  <Icon aria-hidden="true" />
                </MenuItem>)}
            </MenuContent>
          </Menu> : <div role="group" aria-label="Callout placement">
            {calloutSides.map(({ value: placement, label, Icon }) => {
              const active = placement === (selected.placement ?? "auto");
              return <IconButton key={placement} label={label} disabled={disabled} aria-pressed={active}
                density="compact" variant={active ? "default" : "neutral"} onClick={() => place(placement)}>
                <Icon aria-hidden="true" />
              </IconButton>;
            })}
          </div>)}
        </div>
      )}
      {compact && selected && !outsideCrop && deleteMark}
      {!compact && <>
      <div className="draft-label-field">
        <label id="annotation-role-label">Screenshot purpose</label>
        <Select
          items={choices}
          value={value.decorative ? "decorative" : "informative"}
          onValueChange={(role) => {
            onBegin();
            onChange({ ...value, decorative: role === "decorative" });
            onCommit();
          }}
          disabled={disabled}
        >
          <SelectTrigger aria-labelledby="annotation-role-label">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {choices.map((choice) => (
              <SelectItem key={choice.value} value={choice.value}>
                {choice.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <small>
          Choose Decorative only when the image conveys no instruction or
          information. Annotation labels describe marks separately.
        </small>
      </div>
      <AnnotationDescription value={value} disabled={disabled} error={errors.alt} altRef={altRef}
        onBegin={onBegin} onCommit={onCommit} onChange={onChange} />
      {selected && (
        <>
          <h3>Adjust {kind}</h3>
          <p className="content-meta">
            One pixel per adjustment. Keyboard Shift + arrows moves ten; Alt +
            arrows{" "}
            {selected.type === "arrow" ? "adjusts the end point." : "resizes."}
          </p>
          <div className="annotation-nudge" role="group" aria-label={`Move ${kind.toLowerCase()}`}>
            {directions.map(([direction, Icon, x, y]) => (
              <IconButton key={direction} label={`Move ${direction}`} variant="neutral"
                disabled={disabled} onClick={() => onNudge(x, y, "move")}>
                <Icon aria-hidden="true" />
              </IconButton>
            ))}
          </div>
          {selected.type === "arrow" ? (
            <>
              {(["start", "end"] as const).map((endpoint) => (
                <div key={endpoint}>
                  <h3>Adjust {endpoint} point</h3>
                  <div className="annotation-nudge" role="group" aria-label={`Adjust ${endpoint} point`}>
                    {directions.map(([direction, Icon, x, y]) => (
                      <IconButton key={direction} label={`${endpoint === "start" ? "Start" : "End"} ${direction}`}
                        variant="neutral" disabled={disabled} onClick={() => onNudge(x, y, endpoint)}>
                        <Icon aria-hidden="true" />
                      </IconButton>
                    ))}
                  </div>
                </div>
              ))}
            </>
          ) : (
            <div className="annotation-nudge" role="group" aria-label={`Resize ${kind.toLowerCase()}`}>
              {resizeActions.map(([label, Icon, x, y]) => (
                <IconButton key={label} label={label} variant="neutral"
                  disabled={disabled} onClick={() => onNudge(x, y, "resize")}>
                  <Icon aria-hidden="true" />
                </IconButton>
              ))}
            </div>
          )}
          {deleteMark}
        </>
      )}
      </>}
    </aside>
  );
}

export function AnnotationDescription({ value, disabled, error, altRef, onBegin, onCommit, onChange }: {
  value: DocumentAnnotationBaseline;
  disabled: boolean;
  error?: string;
  altRef: RefObject<HTMLTextAreaElement | null>;
  onBegin: () => void;
  onCommit: () => void;
  onChange: (value: DocumentAnnotationBaseline) => void;
}) {
  return (
    <div className="draft-label-field">
      <label htmlFor="annotation-alt">
        Screenshot alt text{value.decorative ? " (optional)" : " (required)"}
      </label>
      <Textarea
        ref={altRef}
        id="annotation-alt"
        value={value.altText}
        maxLength={1000}
        disabled={disabled}
        aria-invalid={!!error}
        aria-describedby={error ? "annotation-alt-error" : "annotation-alt-help"}
        onFocus={onBegin}
        onBlur={onCommit}
        onChange={(event) =>
          onChange({ ...value, altText: event.target.value })
        }
      />
      <small id="annotation-alt-help">
        Describe the screenshot and its important details.
      </small>
      {error && (
        <p id="annotation-alt-error" className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
