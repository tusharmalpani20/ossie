import { revealDocumentNode } from './document-position';
import {useLayoutEffect,useRef,type RefObject} from 'react';

/** Own only initial presentation and explicit Retry; preserve deliberate moves. */
export function useDocumentReaderReadyFocus({scope,enabled,ready,denied,popup,status,initialNodeId}: {
  scope:string;enabled:boolean;ready:boolean;denied:boolean;
  popup:RefObject<HTMLDivElement|null>;status:RefObject<HTMLParagraphElement|null>;
  initialNodeId?:string;
}) {
  const latest=useRef({scope,enabled,ready,denied});latest.current={scope,enabled,ready,denied};
  const deliberateFocus=useRef<HTMLElement|null>(null);
  const live=useRef(false),epoch=useRef(0),frames=useRef<number[]>([]);
  const intent=useRef({scope,eligible:true,origin:null as HTMLElement|null});
  const target=()=> (initialNodeId ? popup.current?.querySelector<HTMLElement>(`[data-reader-node="${CSS.escape(initialNodeId)}"]`) : null)
    ??popup.current?.querySelector<HTMLElement>('.document-draft-preview-heading h1')??null;
  function cancelFrames(){for(const frame of frames.current)cancelAnimationFrame(frame);frames.current=[];}
  useLayoutEffect(()=>{
    live.current=true;
    if(intent.current.scope!==scope)intent.current={scope,eligible:true,origin:null};
    function moved(event:FocusEvent){
      const target=event.target;
      // Modal setup/repair may focus its container. Outside focus belongs to
      // the enclosing Dialog handoff; user-reachable reader controls are inside.
      if(!(target instanceof HTMLElement)||!popup.current?.contains(target)
        ||target===popup.current||target===status.current||target===intent.current.origin)return;
      deliberateFocus.current=target;
      if(!intent.current.eligible)return;
      intent.current.eligible=false;epoch.current++;cancelFrames();
    }
    if(enabled)document.addEventListener('focusin',moved);
    return()=>{live.current=false;epoch.current++;cancelFrames();document.removeEventListener('focusin',moved);};
  },[scope,enabled,popup,status]);
  useLayoutEffect(()=>{
    if(denied){intent.current.eligible=false;epoch.current++;cancelFrames();return;}
    if(!enabled||!ready)return;
    // Loading's Back control moves into the ready reader toolbar. Preserve that
    // deliberate focus instead of letting its removed DOM node drop focus.
    if(!intent.current.eligible) {
      if(deliberateFocus.current?.hasAttribute('data-reader-pending-back') && !deliberateFocus.current.isConnected
        && (document.activeElement===document.body||document.activeElement===popup.current)) {
        popup.current?.querySelector<HTMLElement>('[data-reader-back]')?.focus({preventScroll:true});
      }
      return;
    }
    const owner=epoch.current;
    const current=()=>live.current&&owner===epoch.current&&intent.current.scope===scope&&latest.current.scope===scope
      &&latest.current.enabled&&latest.current.ready&&!latest.current.denied&&intent.current.eligible;
    // Retry's removed button can make the Dialog queue a container-focus repair.
    // Wait past that repair, then recheck user focus ownership before this one handoff.
    frames.current.push(requestAnimationFrame(()=>{
      if(!current())return;
      frames.current.push(requestAnimationFrame(()=>{
        if(!current())return;
        intent.current.eligible=false;frames.current=[];
        const destination=target();
        if(!destination?.isConnected||!destination.getClientRects().length)return;
        if (destination.hasAttribute('data-reader-node')) revealDocumentNode(destination);
        else destination.scrollIntoView({block:'nearest'});
        const options={preventScroll:true,focusVisible:true};destination.focus(options);
      }));
    }));
    return cancelFrames;
  },[scope,enabled,ready,denied,popup,initialNodeId]);
  return {
    initialFocus:()=>{
      if (!ready) return status.current;
      const node = target();
      if (node?.hasAttribute('data-reader-node')) revealDocumentNode(node);
      return node;
    },
    retry(action:()=>void,origin:HTMLElement){
      if(!live.current||latest.current.scope!==scope||latest.current.denied)return;
      epoch.current++;cancelFrames();intent.current={scope,eligible:true,origin};action();
    },
  };
}
