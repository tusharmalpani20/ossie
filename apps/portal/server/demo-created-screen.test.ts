import {expect,test} from 'bun:test';
import {createId,initialDemoCard,initialDemoScreen} from '@ossie/shared';
import {readDemoCreatedScreen,demoCreatedScreenDigest,demoCreatedCardSource} from './demo-created-screen';
import {extensionDigest} from './extension-protocol';
import {demoScreenProposal} from './demo-screen-operations';

const card=()=>initialDemoCard(createId(),createId(),{cardKind:'welcome',title:'  Workspace tour 🐙  ',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:' Review the setup. ',marks:[{type:'bold'}]}]}]},action:{title:'  Start  ',accessibleText:' Start the workspace tour ',style:'primary',destination:{type:'next'}}});
test('initial card receipt snapshot survives JSONB key order and preserves its exact digest and CTA identity',()=>{
 const original=card(),bytes=JSON.stringify(original);
 const reordered=Object.fromEntries(Object.entries(original).reverse());
 expect(readDemoCreatedScreen(reordered)).toEqual(original);
 expect(demoCreatedScreenDigest(reordered)).toBe(extensionDigest(bytes));
 expect(readDemoCreatedScreen(reordered).overlays[0]!.id).toBe(original.overlays[0].id);
 expect(JSON.stringify(original)).toBe(bytes);
 expect(demoCreatedCardSource(reordered,original.id,extensionDigest(bytes))).toEqual({cardKind:original.cardKind,actionId:original.overlays[0].id});
 expect(()=>demoCreatedCardSource(reordered,createId(),extensionDigest(bytes))).toThrow();
 expect(()=>demoCreatedCardSource(reordered,original.id,'0'.repeat(64))).toThrow();
});
test('initial Screenshot receipts keep legacy canonical bytes and reject non-initial snapshots',()=>{
 const screen=initialDemoScreen(createId(),{assetId:createId(),title:'Image',altText:'Workspace'},800,600),bytes=JSON.stringify(screen);
 expect(demoCreatedScreenDigest(Object.fromEntries(Object.entries(screen).reverse()))).toBe(extensionDigest(bytes));
 expect(readDemoCreatedScreen(screen)).toEqual(screen);
 expect(()=>readDemoCreatedScreen({...screen,crop:{x:0,y:0,width:1,height:1}})).toThrow();
 expect(()=>readDemoCreatedScreen({...screen,overlays:card().overlays})).toThrow();
});
test('card original receipts refuse hybrids, missing/foreign action IDs and implicit Finish',()=>{
 const screen=card();
 for(const patch of [{assetId:createId()},{width:800},{overlays:[]},{overlays:[{...screen.overlays[0],id:screen.id}]},{overlays:[{...screen.overlays[0],rect:{x:.1,y:0,width:.9,height:1}}]},{overlays:[{...screen.overlays[0],screenId:createId()}]},{cardKind:'finish'},{body:{type:'doc',content:[{type:'html',text:'<script>'}]}}])expect(()=>readDemoCreatedScreen({...screen,...patch})).toThrow();
});
test('server Screen command accepts copied card create input and preserves legacy Screenshot proposal shape',()=>{
 const original=card(),action=original.overlays[0],contentId=createId(),placement={chapterId:createId(),previousScreenId:null,nextScreenId:null};
 const input={cardKind:original.cardKind,title:original.title,body:original.body,action:{title:action.title,accessibleText:action.accessibleText,style:action.style,destination:action.destination}};
 const request={generation:1,action:'create' as const,screenId:null,screen:input,placement,expectedRevision:1,sourceOperationId:null,expectedOperationId:null};
 const result=demoScreenProposal(contentId,request);
 expect(result).toEqual(request);input.body.content=[];expect(result.screen).toMatchObject({body:{content:[{type:'paragraph'}]}});
 expect(()=>demoScreenProposal(contentId,{...request,contentId})).toThrow();
 expect(()=>demoScreenProposal(contentId,{...request,screen:{...request.screen,assetId:createId()}})).toThrow();
 const image={assetId:createId(),title:'Screenshot',altText:'Workspace'},legacy={...request,screen:image};
 expect(demoScreenProposal(contentId,legacy)).toEqual(legacy);
});
