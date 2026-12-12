import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { demoCtaDestinationLabels, demoDestinationLabels } from "./demo-guide-destination-description";

type Destination = keyof typeof demoDestinationLabels;


export function DemoGuideDestinationSelect({ value, disabled, onChange, button = false, id, errorId }: {
  button?: boolean;
  id?: string;
  errorId?: string;
  value: Destination; disabled: boolean; onChange: (type: Destination) => void;
}) {
  const choices = Object.entries(button ? demoCtaDestinationLabels : demoDestinationLabels).map(([value, label]) => ({ value, label }));
  return <Select items={choices} disabled={disabled} value={value}
    onValueChange={type => { if (type && type !== value) onChange(type as Destination); }}>
    <SelectTrigger id={id} aria-label="On click" aria-invalid={!!errorId} aria-describedby={errorId}><SelectValue /></SelectTrigger>
    <SelectContent>
      {choices.map(choice => <SelectItem key={choice.value} value={choice.value}>{choice.label}</SelectItem>)}
    </SelectContent>
  </Select>;
}
