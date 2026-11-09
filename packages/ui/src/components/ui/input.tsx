// Adapted from https://neobrutalism.dev/r/input.json.
import * as React from "react";
import { Eye, EyeOff } from "lucide-react";

import { IconButton } from "./icon-button";
import { cn } from "#lib/utils";

function NativeInput({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        // Strengthen enabled hints while retaining the disabled treatment.
        "flex h-11 w-full rounded-base border-[length:var(--border-width)] border-border bg-[var(--surface)] selection:bg-main selection:text-main-foreground px-3 py-2 text-sm font-normal text-foreground file:border-0 file:bg-transparent file:text-sm file:font-heading placeholder:text-foreground/50 enabled:placeholder:text-foreground/75 enabled:placeholder:opacity-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-error aria-invalid:ring-error",
        // Preserve the native calendar and use its matching light/dark glyph.
        type === "date" && "min-w-0 [color-scheme:var(--native-control-color-scheme,light)] [&::-webkit-calendar-picker-indicator]:shrink-0 [&::-webkit-calendar-picker-indicator]:opacity-100",
        className,
      )}
      {...props}
    />
  );
}

function Input(props: React.ComponentProps<"input">) {
  return props.type === "search" ? <SearchInput {...props} /> : <NativeInput {...props} />;
}

/** One themed text-clear action for every search field, including uncontrolled inputs. */
function SearchInput({ ref, value, defaultValue, onChange, disabled, readOnly, ...props }: React.ComponentProps<"input">) {
  const input = React.useRef<HTMLInputElement>(null);
  const [draft, setDraft] = React.useState(defaultValue ?? "");
  React.useImperativeHandle(ref, () => input.current!);
  const filled = String(value ?? draft).length > 0;
  return <span data-slot="search-input" className="ossie-search-input">
    <NativeInput {...props} ref={input} type="search" value={value} defaultValue={defaultValue}
      disabled={disabled} readOnly={readOnly} onChange={event => {
        if (value === undefined) setDraft(event.target.value);
        onChange?.(event);
      }} />
    {filled && !readOnly && !disabled && <IconButton type="button" label="Clear search" variant="ghost" className="ossie-search-clear" disabled={disabled}
      onClick={() => {
        const node = input.current;
        if (!node || disabled) return;
        node.focus();
        // Use the native setter so React observes an actual input value change.
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(node, "");
        node.dispatchEvent(new Event("input", { bubbles: true }));
        if (value === undefined) setDraft("");
      }}>
      <svg viewBox="0 0 24 24" fill="none" style={{ width: 18, height: 18 }} aria-hidden="true" focusable="false">
        <path d="m7 7 10 10M17 7 7 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </IconButton>}
  </span>;
}

export { Input };

/** Password reveal shares Input's validation and focus treatment on every surface. */
function PasswordInput(props: Omit<React.ComponentProps<"input">, "type">) {
  const [visible, setVisible] = React.useState(false);
  return (
    <div className="password-control">
      <Input {...props} type={visible ? "text" : "password"} />
      <IconButton
        type="button" variant="ghost" className="password-reveal"
        label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible} disabled={props.disabled}
        onClick={() => setVisible(!visible)}
      >
        {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </IconButton>
    </div>
  );
}
export { PasswordInput };
