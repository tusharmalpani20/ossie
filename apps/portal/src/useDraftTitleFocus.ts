import { useLayoutEffect, useState } from "react";

/** Consume only this editor lifetime's request, after its title owner mounts. */
export function useDraftTitleFocus(scope: string, fieldId: string, disabled: boolean) {
  const [requestedScope, setRequestedScope] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (requestedScope === null) return;
    setRequestedScope(null);
    if (requestedScope !== scope || disabled) return;
    const field = document.getElementById(fieldId);
    if (!(field instanceof HTMLInputElement) || !field.isConnected || field.disabled) return;
    field.focus();
    // The Demo inspector can be below the stage and fixed narrow navigation.
    field.scrollIntoView({ block: "center" });
  }, [requestedScope, scope, fieldId, disabled]);
  return () => {
    if (disabled) return false;
    setRequestedScope(scope);
    return true;
  };
}
