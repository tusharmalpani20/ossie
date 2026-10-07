import {isDeepStrictEqual} from 'node:util';
import {initialDemoCard,initialDemoScreen,type DemoScreen} from '@ossie/shared';
import {ApiError} from './core';
import {readDemoScreenSnapshot} from './demo-screen-replacements';
import {extensionDigest} from './extension-protocol';

/** JSONB order is incidental; creation history must recover its original canonical
 * shape, including the one durable card action rather than today's edited state. */
export function readDemoCreatedScreen(value:unknown):DemoScreen {
 const screen=readDemoScreenSnapshot(value);
 let initial:DemoScreen;
 if('cardKind' in screen) {
  const action=screen.overlays[0];
  initial=initialDemoCard(screen.id,action.id,{cardKind:screen.cardKind,title:screen.title,body:screen.body,
   action:{title:action.title,accessibleText:action.accessibleText,style:action.style,destination:action.destination}});
 } else {
  initial=initialDemoScreen(screen.id,{assetId:screen.assetId,title:screen.title,altText:screen.altText},screen.width,screen.height);
 }
 if(!isDeepStrictEqual(screen,initial))throw new ApiError(409,'The original Screen creation could not be confirmed.');
 return initial;
}
export function demoCreatedScreenDigest(value:unknown):string {
 return extensionDigest(JSON.stringify(readDemoCreatedScreen(value)));
}
export function demoCreatedCardSource(value:unknown,screenId:string,digest:string) {
 const screen=readDemoCreatedScreen(value);
 if(!('cardKind' in screen)||screen.id!==screenId||extensionDigest(JSON.stringify(screen))!==digest)
  throw new ApiError(409,'The original card creation could not be confirmed.');
 return {cardKind:screen.cardKind,actionId:screen.overlays[0].id};
}
