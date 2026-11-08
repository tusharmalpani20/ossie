import { requireScreenshot } from "./test-demo-screenshot";
import { expect,test } from "bun:test";
import { buildCaptureDraft,createId,decodeDraft,initialDemoCta } from "@ossie/shared";
import { describeNewDemoGuide } from "./demo-guide-insertion-context";
import { demoCtaInsertionContext,describeNewDemoCta } from "./demo-cta-insertion-context";
function fixture(){
  const draft=decodeDraft(buildCaptureDraft("demo","Local CTA review","Summary",["Welcome","Continue"].map(instruction=>({assetId:createId(),width:800,height:600,instruction,altText:"Screenshot",sourceUrl:null,click:{x:.5,y:.5}}))).state);
  if(draft.kind!=="demo")throw Error("Expected Demo");return draft;
}
const rect={x:.1,y:.2,width:.3,height:.15};
test("creation gap is after the last mixed Overlay and follows current visible Screen order",()=>{
  const draft=fixture(),screen=requireScreenshot(draft.chapters[0]!.screens[0]!),last=initialDemoCta(createId(),{title:"Existing CTA",accessibleText:"Finish Demo",rect,style:"neutral",destination:{type:"finish"}});
  screen.overlays.push(last);
  expect(demoCtaInsertionContext(draft,screen.id).placement).toEqual({screenId:screen.id,previousOverlayId:last.id,nextOverlayId:null});
  expect(demoCtaInsertionContext(draft,screen.id).destination).toEqual({type:"next"});
  expect(demoCtaInsertionContext(draft,requireScreenshot(draft.chapters[0]!.screens[1]!).id).destination).toEqual({type:"finish"});
  expect(demoCtaInsertionContext(draft,createId()).placement).toBeNull();
});
test("local canonical CTA resolves all five choices without mutating the retained Draft",()=>{
  const draft=fixture(),before=JSON.stringify(draft),screen=requireScreenshot(draft.chapters[0]!.screens[0]!),target=requireScreenshot(draft.chapters[0]!.screens[1]!),id=createId();
  const describe=(destination:Parameters<typeof describeNewDemoCta>[4])=>describeNewDemoCta(draft,screen.id,id,rect,destination);
  expect(describe({type:"next"}).route.targetScreenId).toBe(target.id);
  expect(describe({type:"screen",screenId:target.id}).route.targetScreenId).toBe(target.id);
  expect(describe({type:"chapter",chapterId:draft.chapters[0]!.id}).route.targetScreenId).toBe(screen.id);
  expect(describe({type:"url",url:"https://example.test/help"}).target).toBe("https://example.test/help");
  expect(describe({type:"finish"}).target).toBe("Completes the Demo");
  expect(JSON.stringify(draft)).toBe(before);expect(screen.overlays.some(overlay=>overlay.id===id)).toBe(false);
});
test("review cannot resolve terminal Next, empty Chapter, missing target or unsafe URL as an available action",()=>{
  const draft=fixture(),last=requireScreenshot(draft.chapters[0]!.screens[1]!),emptyId=createId();draft.chapters.push({id:emptyId,title:"Empty Chapter",screens:[]});
  const describe=(destination:Parameters<typeof describeNewDemoCta>[4])=>describeNewDemoCta(draft,last.id,createId(),rect,destination);
  expect(describe({type:"next"}).error).toBe("There is no next Screen.");
  expect(describe({type:"chapter",chapterId:emptyId}).error).toBe("The target Chapter has no Screen.");
  expect(describe({type:"screen",screenId:createId()}).error).toBe("The target Screen is unavailable.");
  expect(()=>describe({type:"url",url:"javascript:alert(1)"})).toThrow();
});

test("authored card action cannot become an arbitrary CTA insertion parent", async()=>{
  const { initialDemoCard } = await import("@ossie/shared");
  const { textNoteEndContext } = await import("./demo-text-note-dialog-review");
  const draft=fixture(),card=initialDemoCard(createId(),createId(),{
    cardKind:"welcome",title:"Introduction",body:{type:"doc",content:[{type:"paragraph",content:[{type:"text",text:"Start the walkthrough."}]}]},
    action:{title:"Begin",accessibleText:"Begin the walkthrough",style:"primary",destination:{type:"next"}},
  });
  draft.chapters[0]!.screens.unshift(card);
  const before=JSON.stringify(draft);
  expect(demoCtaInsertionContext(draft,card.id).screen).toBeUndefined();
  expect(demoCtaInsertionContext(draft,card.id).placement).toBeNull();
  expect(textNoteEndContext(draft,card.id).screen).toBeUndefined();
  expect(textNoteEndContext(draft,card.id).placement).toBeNull();
  expect(()=>describeNewDemoCta(draft,card.id,createId(),rect,{type:"finish"})).toThrow("screenshot Screen");
  expect(JSON.stringify(draft)).toBe(before);
});

test("new Guide can stay or choose a route before insertion without changing the Draft", () => {
  const draft=fixture(),before=JSON.stringify(draft),screen=requireScreenshot(draft.chapters[0]!.screens[0]!),last=requireScreenshot(draft.chapters[0]!.screens[1]!);
  const describe=(destination:Parameters<typeof describeNewDemoGuide>[3])=>describeNewDemoGuide(draft,screen.id,createId(),destination);
  expect(describe({type:"none"}).route.status).toBe("stay");
  expect(describe({type:"next"}).route.targetScreenId).toBe(last.id);
  expect(describe({type:"screen",screenId:last.id}).route.targetScreenId).toBe(last.id);
  expect(describe({type:"chapter",chapterId:draft.chapters[0]!.id}).route.targetScreenId).toBe(screen.id);
  expect(describe({type:"url",url:"https://example.test/help"}).target).toBe("https://example.test/help");
  expect(describe({type:"finish"}).route.status).toBe("finish");
  expect(describeNewDemoGuide(draft,last.id,createId(),{type:"next"}).error).toBe("There is no next Screen.");
  expect(()=>describeNewDemoGuide(draft,createId(),createId(),{type:"none"})).toThrow("screenshot Screen");
  expect(JSON.stringify(draft)).toBe(before);
});
