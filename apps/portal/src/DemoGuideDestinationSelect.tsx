import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { demoDestinationLabels } from "./demo-guide-destination-description";

type Destination = keyof typeof demoDestinationLabels;
const choices = Object.entries(demoDestinationLabels).map(([value, label]) => ({ value, label }));

export function DemoGuideDestinationSelect({ value, disabled, onChange }: {
  value: Destination; disabled: boolean; onChange: (type: Destination) => void;
}) {
  return <Select items={choices} disabled={disabled} value={value}
    onValueChange={type => { if (type && type !== value) onChange(type as Destination); }}>
    <SelectTrigger aria-label="On click"><SelectValue /></SelectTrigger>
    <SelectContent>
      {choices.map(choice => <SelectItem key={choice.value} value={choice.value}>{choice.label}</SelectItem>)}
    </SelectContent>
  </Select>;
}
