import { useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import './demo-screen-type-dialog.css';

export type DemoScreenChoice = 'screenshot' | 'welcome' | 'finish';
type ChoiceKind = DemoScreenChoice | 'capture';
const choices: readonly { kind: ChoiceKind; title: string; description: string }[] = [
  { kind: 'welcome', title: 'Welcome card', description: 'Introduce your Demo and give viewers a button to continue.' },
  { kind: 'finish', title: 'Finish card', description: 'Close your Demo with a message and a Finish button.' },
  { kind: 'capture', title: 'Capture', description: 'Record new Screens here with the Ossie extension.' },
  { kind: 'screenshot', title: 'Screenshot', description: 'Use an image from this Project’s Media Library.' },
];

function ChoiceIllustration({ kind }: { kind: ChoiceKind }) {
  return <svg className="demo-screen-choice-art" viewBox="0 0 240 96" fill="none" aria-hidden="true">
    <rect x="25" y="7" width="190" height="82" rx="8" className="demo-screen-choice-frame" />
    {kind === 'welcome' || kind === 'finish' ? <>
      {kind === 'finish' ? <><circle cx="120" cy="31" r="11" className="demo-screen-choice-accent" /><path d="m115 31 4 4 7-8" stroke="var(--main-foreground)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></> : <><path d="M77 30h86M91 39h58" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /><path d="M88 50h64" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".4" /></>}
      {kind === 'finish' && <path d="M89 52h62" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />}
      <rect x="94" y="63" width="52" height="15" rx="4" className="demo-screen-choice-accent" />
      <path d={kind === 'welcome' ? 'M113 70.5h13m-3-3 3 3-3 3' : 'm116 70 3 3 6-6'} stroke="var(--main-foreground)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </> : kind === 'capture' ? <>
      <path d="M25 24h190" stroke="currentColor" strokeOpacity=".3" /><circle cx="37" cy="16" r="2" fill="currentColor" /><circle cx="45" cy="16" r="2" fill="currentColor" opacity=".4" />
      <rect x="38" y="35" width="70" height="40" rx="4" className="demo-screen-choice-muted" /><path d="M122 39h71M122 48h52M122 57h64" stroke="currentColor" strokeOpacity=".4" strokeWidth="3" strokeLinecap="round" />
      <circle cx="73" cy="55" r="11" className="demo-screen-choice-accent" /><circle cx="73" cy="55" r="4" fill="var(--main-foreground)" />
      <path d="m172 65 13 7-7 2-2 7-4-16Z" fill="var(--main)" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </> : <>
      <rect x="76" y="22" width="88" height="52" rx="5" className="demo-screen-choice-muted" /><circle cx="141" cy="36" r="6" className="demo-screen-choice-accent" />
      <path d="m81 68 24-26 19 19 11-11 24 18" stroke="var(--main)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </>}
  </svg>;
}

export function DemoScreenTypeDialog({ onChoose, onClose, returnFocus, onCapture, captureDisabled = false }: {
  onCapture?: () => boolean; captureDisabled?: boolean; onChoose: (kind: DemoScreenChoice) => void;
  onClose: () => void; returnFocus?: () => HTMLElement | null;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const handingOff = useRef(false);
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="demo-screen-type-dialog" initialFocus={heading} finalFocus={returnFocus ? () => handingOff.current ? false : returnFocus() : undefined}>
      <header className="demo-screen-type-header">
        <DialogTitle ref={heading} tabIndex={-1}>Add Screen</DialogTitle>
        <DialogDescription>Choose what to add to your Demo.</DialogDescription>
      </header>
      <div className="demo-screen-type-body">
        <div className="demo-screen-type-options">
          {choices.filter(choice => choice.kind !== 'capture' || onCapture).map(choice => <Button key={choice.kind} variant="outline" className="demo-screen-type-option"
            disabled={choice.kind === 'capture' && captureDisabled} onClick={() => {
              if (choice.kind === 'capture') handingOff.current = onCapture?.() ?? false;
              else { handingOff.current = true; onChoose(choice.kind); }
            }}>
            <ChoiceIllustration kind={choice.kind} /><strong>{choice.title}</strong><span>{choice.description}</span>
          </Button>)}
        </div>
      </div>
      <footer className="demo-screen-type-footer"><IconButton label="Cancel" variant="neutral" onClick={onClose}><ArrowLeft aria-hidden="true" /></IconButton></footer>
    </DialogContent>
  </Dialog>;
}
