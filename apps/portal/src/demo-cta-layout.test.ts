import { expect, test } from "bun:test";
import { fitDemoCtaButton } from "./demo-cta-layout";
test("narrow CTA fits a readable target inside the stage without changing source geometry", () => {
  const rect={x:.9,y:.9,width:.1,height:.1},before=structuredClone(rect);
  expect(fitDemoCtaButton(rect,300,200,64)).toEqual({left:256,top:136,width:44,height:64,fitted:true,overflow:false});
  expect(rect).toEqual(before);
  expect(fitDemoCtaButton(rect,30,20,64)).toEqual({left:0,top:0,width:30,height:20,fitted:true,overflow:true});
});
test("a roomy authored CTA keeps its position and size, while long labels fit with explicit overflow", () => {
  expect(fitDemoCtaButton({x:.2,y:.3,width:.5,height:.2},800,600,60)).toEqual({left:160,top:180,width:400,height:120,fitted:false,overflow:false});
  expect(fitDemoCtaButton({x:.2,y:.8,width:.5,height:.1},400,200,320)).toEqual({left:80,top:0,width:200,height:200,fitted:true,overflow:true});
});
test("intrinsic label width prevents narrow letter stacks and stays bounded by the stage", () => {
  const rect={x:.8,y:.5,width:.05,height:.05},before=structuredClone(rect);
  expect(fitDemoCtaButton(rect,300,200,44,160)).toEqual({left:140,top:100,width:160,height:44,fitted:true,overflow:false});
  expect(fitDemoCtaButton(rect,300,200,80,600)).toEqual({left:0,top:100,width:300,height:80,fitted:true,overflow:false});
  expect(rect).toEqual(before);
});
