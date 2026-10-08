import {useRef} from 'react';
import {Button} from '@ossie/ui/components/button';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@ossie/ui/components/dialog';
import './demo-screen-type-dialog.css';

export type DemoScreenChoice='screenshot'|'welcome'|'finish';
const choices:readonly {kind:DemoScreenChoice;title:string;description:string}[]=[
 {kind:'screenshot',title:'Screenshot',description:'Choose an existing image from this Project’s Media Library.'},
 {kind:'welcome',title:'Welcome card',description:'Introduce the Demo with text and one explicit continue action.'},
 {kind:'finish',title:'Finish card',description:'Show a closing message and one explicit Finish action.'},
];
export function DemoScreenTypeDialog({onChoose,onClose,returnFocus,onCapture,captureDisabled=false}:{onCapture?:()=>void;captureDisabled?:boolean;onChoose:(kind:DemoScreenChoice)=>void;onClose:()=>void;returnFocus?:()=>HTMLElement|null}){
 const heading=useRef<HTMLHeadingElement>(null);
 const handingOff=useRef(false);
 return <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
  <DialogContent className="demo-screen-type-dialog" initialFocus={heading} finalFocus={returnFocus ? ()=>handingOff.current ? false : returnFocus() : undefined}>
   <DialogTitle ref={heading} tabIndex={-1}>Add Screen</DialogTitle>
   <DialogDescription>Choose what to add. Review its content and position before creating it.</DialogDescription>
   <div className="demo-screen-type-options">
    {onCapture && <Button variant="outline" className="demo-screen-type-option" disabled={captureDisabled} onClick={()=>{handingOff.current=true;onCapture();}}><strong>Capture</strong><span>Prepare this exact position, then record using the Ossie extension.</span></Button>}
    {choices.map(choice=><Button key={choice.kind} variant="outline" className="demo-screen-type-option" onClick={()=>{handingOff.current=true;onChoose(choice.kind);}}>
     <strong>{choice.title}</strong><span>{choice.description}</span>
    </Button>)}
   </div>
   <small>Cards are ordered Screens. Adding one does not change existing destinations.</small>
   <div className="demo-dialog-actions"><Button variant="outline" onClick={onClose}>Cancel</Button></div>
  </DialogContent>
 </Dialog>;
}
