// Adapted from https://neobrutalism.dev/r/input.json.
import * as React from "react";

import { cn } from "#lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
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

export { Input };

/** Password reveal shares Input's validation and focus treatment on every surface. */
function PasswordInput(props: Omit<React.ComponentProps<"input">, "type">) {
  const [visible, setVisible] = React.useState(false);
  return (
    <div className="password-control">
      <Input {...props} type={visible ? "text" : "password"} />
      <button
        type="button"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        onClick={() => setVisible(!visible)}
      >
        {visible ? "Hide" : "Show"}
      </button>
    </div>
  );
}
export { PasswordInput };
