import type { ReactNode } from "react";
import { ArrowUpRight, Blend, Crop, EyeOff, Highlighter, Square } from "lucide-react";
import { IconButton } from "@ossie/ui/components/icon-button";
import type { DocumentAnnotation } from "@ossie/shared";
import "./document-screenshot-toolbar.css";

export type DocumentScreenshotTool = DocumentAnnotation["type"] | "select" | "redact" | "crop";

const tools = [
  ["highlight", "Highlight", Highlighter],
  ["arrow", "Arrow", ArrowUpRight],
  ["box", "Box", Square],
  ["blur", "Blur", Blend],
  ["redact", "Redact screenshot", EyeOff],
  ["crop", "Crop screenshot", Crop],
] as const;

export function DocumentScreenshotToolbar({ disabled, selected, onTool, children }: {
  disabled: boolean;
  selected?: DocumentScreenshotTool;
  onTool: (tool: DocumentScreenshotTool) => void;
  children?: ReactNode;
}) {
  return <div className="document-screenshot-toolbar" role="group" aria-label="Screenshot tools">
    {tools.map(([tool, label, Icon]) => <IconButton key={tool} label={label} density="compact"
      variant={selected === tool ? "default" : "neutral"} disabled={disabled}
      aria-pressed={selected === tool} data-screenshot-tool={tool} onClick={() => onTool(tool)}>
      <Icon aria-hidden="true" />
    </IconButton>)}
    {children}
  </div>;
}
