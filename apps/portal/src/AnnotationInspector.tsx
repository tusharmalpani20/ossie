import { annotationKind } from "./AnnotationOverlay";
import type { MarkAdjustment } from "./annotation-geometry";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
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
  labelRef: RefObject<HTMLInputElement | null>;
  altRef: RefObject<HTMLTextAreaElement | null>;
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
  const choices = [
    { value: "informative", label: "Informative screenshot" },
    { value: "decorative", label: "Decorative screenshot" },
  ];
  const kind = annotationKind(selected?.type ?? "highlight");
  return (
    <aside className="workspace-card annotation-inspector">
      <h2>
        {selected
          ? `${kind} ${value.annotations.findIndex((mark) => mark.id === selected.id) + 1}`
          : "Screenshot details"}
      </h2>
      {selected?.type === "blur" && (
        <p className="content-note">
          Blur changes appearance only. The original screenshot still contains
          these pixels.
        </p>
      )}
      {selected && (
        <div className="draft-label-field">
          <label htmlFor="annotation-label">{kind} accessible label</label>
          <Input
            ref={labelRef}
            id="annotation-label"
            value={selected.label}
            maxLength={1000}
            disabled={disabled}
            aria-invalid={!!errors.label}
            aria-describedby="annotation-label-help annotation-label-error"
            onFocus={onBegin}
            onBlur={onCommit}
            onChange={(event) => label(event.target.value)}
          />
          <small id="annotation-label-help">
            Describe the area this {kind.toLowerCase()} draws attention to.
          </small>
          {errors.label && (
            <p id="annotation-label-error" className="field-error">
              {errors.label}
            </p>
          )}
        </div>
      )}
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
          aria-invalid={!!errors.alt}
          aria-describedby="annotation-alt-help annotation-alt-error"
          onFocus={onBegin}
          onBlur={onCommit}
          onChange={(event) =>
            onChange({ ...value, altText: event.target.value })
          }
        />
        <small id="annotation-alt-help">
          Describe the screenshot and relevant marked information. Decorative
          images use empty alternative text when rendered.
        </small>
        {errors.alt && (
          <p id="annotation-alt-error" className="field-error">
            {errors.alt}
          </p>
        )}
      </div>
      {selected && (
        <>
          <h3>Adjust {kind}</h3>
          <p className="content-meta">
            One pixel per adjustment. Keyboard Shift + arrows moves ten; Alt +
            arrows{" "}
            {selected.type === "arrow" ? "adjusts the end point." : "resizes."}
          </p>
          <div className="annotation-nudge">
            {[
              ["Move left", -1, 0],
              ["Move up", 0, -1],
              ["Move down", 0, 1],
              ["Move right", 1, 0],
            ].map(([label, x, y]) => (
              <Button
                key={String(label)}
                variant="neutral"
                disabled={disabled}
                onClick={() => onNudge(Number(x), Number(y), "move")}
              >
                {label}
              </Button>
            ))}
          </div>
          {selected.type === "arrow" ? (
            <>
              {(["start", "end"] as const).map((endpoint) => (
                <div key={endpoint}>
                  <h3>Adjust {endpoint} point</h3>
                  <div className="annotation-nudge">
                    {[
                      ["Left", -1, 0],
                      ["Up", 0, -1],
                      ["Down", 0, 1],
                      ["Right", 1, 0],
                    ].map(([label, x, y]) => (
                      <Button
                        key={String(label)}
                        variant="neutral"
                        disabled={disabled}
                        onClick={() => onNudge(Number(x), Number(y), endpoint)}
                      >
                        {endpoint === "start" ? "Start" : "End"}{" "}
                        {String(label).toLowerCase()}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
            </>
          ) : (
            <div className="annotation-nudge">
              {[
                ["Narrower", -1, 0],
                ["Wider", 1, 0],
                ["Shorter", 0, -1],
                ["Taller", 0, 1],
              ].map(([label, x, y]) => (
                <Button
                  key={String(label)}
                  variant="neutral"
                  disabled={disabled}
                  onClick={() => onNudge(Number(x), Number(y), "resize")}
                >
                  {label}
                </Button>
              ))}
            </div>
          )}
          <Button variant="danger" disabled={disabled} onClick={onRemove}>
            Remove {kind}
          </Button>
        </>
      )}
    </aside>
  );
}
