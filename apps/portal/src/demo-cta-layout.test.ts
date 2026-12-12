import { expect, test } from "bun:test";
import { compactCtaBounds, croppedCtaLabel, fitDemoCtaButton } from "./demo-cta-layout";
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

test("cropped button labels center inside the visible part without moving the original target", () => {
  const fit = fitDemoCtaButton({ x:.25, y:.25, width:.5, height:.5 }, 400, 200, 24);
  const original = { ...fit };
  expect(croppedCtaLabel(fit, { x:0, y:0, width:1, height:1 }, 400, 200, 70, 24)).toBeUndefined();
  expect(croppedCtaLabel(fit, { x:.5, y:.5, width:.5, height:.5 }, 400, 200, 70, 24))
    .toEqual({ translate:"50px 25px", tooSmall:false });
  expect(croppedCtaLabel(fit, { x:0, y:0, width:.5, height:.5 }, 400, 200, 120, 24))
    .toEqual({ translate:"-50px -25px", tooSmall:true });
  expect(fit).toEqual(original);
});

test("a cropped sliver stays actionable without painting over the entire screen", () => {
  const crop = { x:.1, y:.1, width:.75, height:.8 };
  expect(compactCtaBounds({ x:.844, y:.35, width:.15, height:.18 }, crop, 400, 200))
    .toEqual({ left:296, top:66, width:44, height:44 });
  expect(compactCtaBounds({ x:.86, y:.35, width:.1, height:.18 }, crop, 400, 200)).toBeUndefined();
});

test("an oversized playback label also uses a compact action with no horizontal crop", () => {
  const fit = fitDemoCtaButton({ x:.69, y:.35, width:.24, height:.18 }, 288, 160, 30, 410);
  for (const crop of [{ x:0, y:.1, width:1, height:.8 }, { x:0, y:0, width:1, height:1 }]) {
    expect(croppedCtaLabel(fit, crop, 288, 160, 390, 24)?.tooSmall).toBe(true);
  }
});

test("a desktop label cannot double a small action and cover over half the image", () => {
  const crop = { x:0, y:.1, width:1, height:.8 };
  const fit = fitDemoCtaButton({ x:.69, y:.35, width:.24, height:.18 }, 1000, 400, 30, 520);
  expect(croppedCtaLabel(fit, crop, 1000, 400, 504, 24, 240)?.tooSmall).toBe(true);
  expect(croppedCtaLabel(fit, crop, 1000, 400, 504, 24, 520)).toBeUndefined();
});
