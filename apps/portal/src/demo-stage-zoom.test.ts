import {expect,test} from 'bun:test';
import {demoStageWidth} from './demo-stage-zoom';
import {displayedImageBounds,pointFromPointer,dragGuidePoint} from './demo-guide-position';

test('Fit uses available width and remaining viewport height for either aspect ratio',()=>{
  expect(demoStageWidth(1600,900,400,'fit')).toBe(400);
  expect(demoStageWidth(360,720,400,'fit',480)).toBe(240);
  expect(demoStageWidth(1600,900,1200,'fit',800)).toBe(1200);
  expect(demoStageWidth(80,48,1200,'fit',650)).toBe(420);
  expect(demoStageWidth(620,670,1200,'fit',900)).toBe(620);
});
test('explicit zoom uses source pixels even when it exceeds the narrow viewport',()=>{
  expect(demoStageWidth(1600,900,320,'200')).toBe(3200);
  expect(demoStageWidth(360,720,320,'50')).toBe(180);
});
test('magnified scrolled landscape and portrait map pointer/drag back to unchanged source coordinates',()=>{
  const landscape=displayedImageBounds({left:-600,top:-100,width:3200,height:1800},1600,900);
  expect(pointFromPointer(landscape,200,800)).toEqual({x:.25,y:.5});
  expect(dragGuidePoint(landscape,{x:.25,y:.5},{x:200,y:800},{x:520,y:980})).toEqual({x:.35,y:.6});
  const portrait=displayedImageBounds({left:-100,top:-300,width:720,height:1440},360,720);
  expect(pointFromPointer(portrait,80,420)).toEqual({x:.25,y:.5});
});
