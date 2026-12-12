import { Button } from "@ossie/ui/components/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ossie/ui/components/menu";
import { Check, ChevronDown, FileText, MonitorPlay } from "lucide-react";
import { useEffect, useState, type Ref } from "react";
import type { CaptureKind } from "./capture-ui-types";

// This preference contains only the format. Never reuse a previous destination.
const formatKey = "ossie.captureFormat";

function preferredFormat(): CaptureKind {
  try {
    return localStorage.getItem(formatKey) === "demo" ? "demo" : "document";
  } catch {
    return "document";
  }
}

export function CaptureStart({ disabled, startRef, onStart }: {
  disabled: boolean;
  startRef: Ref<HTMLButtonElement>;
  onStart(kind: CaptureKind, button: HTMLButtonElement): void;
}) {
  const [format, setFormat] = useState(preferredFormat);
  useEffect(() => {
    const update = (event: StorageEvent) => {
      if (event.key === formatKey || event.key === null) setFormat(preferredFormat());
    };
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, []);

  const label = format === "demo" ? "Demo" : "Document";
  const Icon = format === "demo" ? MonitorPlay : FileText;
  return <div className="capture-start-actions" role="group" aria-label="Capture">
    <Button ref={startRef} disabled={disabled} variant="noShadow"
      aria-label={`Start ${label} capture`} onClick={event => onStart(format, event.currentTarget)}>
      <Icon aria-hidden="true" />
      Start {label} capture
    </Button>
    <Menu>
      <MenuTrigger disabled={disabled} aria-label="Capture type" title="Capture type"
        render={<Button size="icon" variant="noShadow" />}>
        <ChevronDown aria-hidden="true" />
      </MenuTrigger>
      <MenuContent align="end">
        {(["document", "demo"] as const).map(kind => (
          <MenuItem key={kind} onClick={() => {
            setFormat(kind);
            try { localStorage.setItem(formatKey, kind); } catch { /* Use the in-memory preference. */ }
          }}>
            {kind === "demo" ? <MonitorPlay aria-hidden="true" /> : <FileText aria-hidden="true" />}
            {kind === "demo" ? "Demo" : "Document"}
            {format === kind && <Check className="ml-auto" aria-label="Selected" />}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  </div>;
}
