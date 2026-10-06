import { initialDemoCta, type DemoCta, type DemoCtaPlacement, type DemoDraft, type DemoGuideDestination } from "@ossie/shared";
import { describeDemoGuideDestination } from "./demo-guide-destination-description";

export function demoCtaInsertionContext(draft: DemoDraft, screenId: string) {
  const screens=draft.chapters.flatMap(chapter=>chapter.screens),index=screens.findIndex(screen=>screen.id===screenId),screen=screens[index];
  const placement:DemoCtaPlacement|null=screen?{screenId,previousOverlayId:screen.overlays.at(-1)?.id??null,nextOverlayId:null}:null;
  const destination:DemoGuideDestination=screens[index+1]?{type:"next"}:{type:"finish"};
  return {screen,placement,destination};
}
/** Resolve a local canonical CTA without touching the shared native Draft or allocating a saved Overlay. */
export function describeNewDemoCta(draft:DemoDraft,screenId:string,id:string,rect:DemoCta["rect"],destination:DemoGuideDestination){
  const cta=initialDemoCta(id,{title:"Proposed CTA",accessibleText:"Proposed CTA action",rect,destination,style:"primary"});
  const proposed={...draft,chapters:draft.chapters.map(chapter=>({...chapter,screens:chapter.screens.map(screen=>screen.id===screenId?{...screen,overlays:[...screen.overlays,cta]}:screen)}))};
  return describeDemoGuideDestination(proposed,id);
}
