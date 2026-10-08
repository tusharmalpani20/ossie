import type { DemoDraft, DemoScreenPlacement } from '@ossie/shared';
import { DemoScreenTypeDialog, type DemoScreenChoice } from './DemoScreenTypeDialog';
import { DemoCardInsertDialog } from './DemoCardInsertDialog';
import { DemoScreenInsertDialog } from './DemoScreenInsertDialog';
import type { useDraftCollaboration } from './useDraftCollaboration';

/** One frozen insertion intent owns type selection and its subsequent reviewed creation. */
export function DemoScreenInsertionDialogs({draft,placement,screenChoice,projectId,contentId,generation,collaboration,
 returnFocus:insertionReturnFocus,onFailure,onChoose,onCapture,captureDisabled,onClose,onCreated}:{
 draft:DemoDraft;placement:DemoScreenPlacement|null;screenChoice:DemoScreenChoice|null;projectId:string;contentId:string;generation:number;
 collaboration:ReturnType<typeof useDraftCollaboration>;returnFocus:()=>HTMLElement|null;onFailure:(reason:unknown)=>Promise<boolean>;
 onChoose:(choice:DemoScreenChoice)=>void;onCapture:()=>boolean;captureDisabled:boolean;onClose:()=>void;onCreated:(id:string,notice:string)=>void;
}) { return <>
    {placement && screenChoice === null && <DemoScreenTypeDialog onChoose={onChoose} onCapture={onCapture} captureDisabled={captureDisabled} onClose={onClose} returnFocus={insertionReturnFocus} />}
    {placement && screenChoice && screenChoice !== 'screenshot' && <DemoCardInsertDialog
      key={`${contentId}:${generation}:${screenChoice}`} draft={draft} cardKind={screenChoice} placement={placement}
      state={collaboration.demoScreen} stale={collaboration.stale} connected={collaboration.connected && collaboration.synced} returnFocus={insertionReturnFocus}
      onPrepare={collaboration.reviewDemoScreenInsertion} onCreate={async(input,anchor,revision)=>{
        const id=await collaboration.createDemoCard(input,anchor,revision);onCreated(id,"Card added at the reviewed position.");
      }} onCheck={()=>void collaboration.checkDemoScreen()} onReview={collaboration.dismissDemoScreen}
      onClose={()=>{collaboration.dismissDemoScreen();onClose();}} />}
    {placement && screenChoice === 'screenshot' && <DemoScreenInsertDialog projectId={projectId} uploadScopeKey={`${contentId}:${generation}`} draft={draft} placement={placement} state={collaboration.demoScreen} stale={collaboration.stale} returnFocus={insertionReturnFocus}
      onFailure={onFailure} onPrepare={collaboration.reviewDemoScreenInsertion} onCreate={async (input, anchor, revision, dimensions) => {
        const id = await collaboration.createDemoScreen(input, anchor, revision, dimensions); onCreated(id,"Screen added at the reviewed position.");
      }} onCheck={() => void collaboration.checkDemoScreen()} onReview={collaboration.dismissDemoScreen} onClose={() => { collaboration.dismissDemoScreen(); onClose(); }} />}
 </>; }
