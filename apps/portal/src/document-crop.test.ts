import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DocumentAnnotatedImage } from "./DocumentAnnotatedImage";
import { expect, test } from "bun:test";
import { AnnotationHistory } from "./annotation-history";
import { cropProjection, drawnCrop } from "./document-crop";
import {CropStage as SharedCropStage} from '@ossie/ui/components/crop-stage';
import {CropStage} from './CropStage';
test('shared crop stage preserves portal identity, source geometry and named region accessibility with a thumbnail',()=>{
 expect(CropStage).toBe(SharedCropStage);
 const html=renderToStaticMarkup(createElement(CropStage,{src:'/protected/thumbnail',altText:'Workflow',annotations:[],
  crop:{x:.2,y:.3,width:.4,height:.5},source:{width:1001,height:667},previewDimensions:{width:480,height:320},regionName:'redaction',disabled:false,
  onBegin:()=>{},onChange:()=>{},onCommit:()=>{},onCancel:()=>{},onFailed:()=>{}}));
 expect(html).toContain('Source screenshot redaction. Arrow keys move; Alt and arrows resize.');
 // Corner controls need measured client bounds; native browser acceptance checks their names and hit areas.
 expect(html).toContain(`aspect-ratio:${1001/667}`);expect(html).toContain('left:20%;top:30%;width:40%;height:50%');
});
test("non-square source projects image and marks through the same crop", () => {
  expect(
    cropProjection(
      { width: 1600, height: 900 },
      { x: 0.25, y: 0.2, width: 0.5, height: 0.4 },
    ),
  ).toEqual({
    aspectRatio: 800 / 360,
    width: "200%",
    height: "250%",
    left: "-50%",
    top: "-50%",
  });
  const tiny = cropProjection(
    { width: 1600, height: 900 },
    { x: 0, y: 0, width: 1e-310, height: 1e-310 },
  );
  expect(tiny).toBeNull();
});
test("candidate full-image removal can be undone; Cancel never changes main history and Apply is one action", () => {
  const crop = { x: 0.1, y: 0.2, width: 0.6, height: 0.5 };
  const main = new AnnotationHistory({ crop });
  const candidate = new AnnotationHistory<typeof crop | null>(null);
  candidate.change(crop);
  candidate.commit();
  expect(candidate.undoCount).toBe(1);
  candidate.undo();
  expect(candidate.value).toBeNull();
  candidate.redo();
  expect(candidate.value).toEqual(crop);
  candidate.change(null);
  candidate.commit();
  candidate.undo();
  expect(candidate.value).toEqual(crop);
  candidate.change(null);
  candidate.cancel();
  expect(candidate.value).toEqual(crop);
  expect(main.undoCount).toBe(0);
  const next = { ...crop, x: 0.2 };
  candidate.change(next);
  candidate.commit();
  main.change({ crop: candidate.value! });
  main.commit();
  expect(main.undoCount).toBe(1);
  main.undo();
  expect(main.value.crop).toEqual(crop);
});

test("cropped source stays hidden until intrinsic dimensions are known; original URL and mark coordinates are retained", () => {
  const html = renderToStaticMarkup(
    createElement(DocumentAnnotatedImage, {
      src: "/protected/original",
      altText: "Workflow",
      crop: { x: 0.25, y: 0.2, width: 0.5, height: 0.4 },
      annotations: [
        {
          id: "mark",
          type: "box",
          x: 0.1,
          y: 0.3,
          width: 0.2,
          height: 0.1,
          label: "Outside context",
        },
      ],
    }),
  );
  expect(html).toContain("visibility:hidden");
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain("Loading cropped screenshot");
  expect(html).toContain('src="/protected/original"');
  expect(html).toContain('x="0.1"');
  const legacy = renderToStaticMarkup(
    createElement(DocumentAnnotatedImage, {
      src: "/protected/original",
      altText: "Workflow",
      annotations: [],
    }),
  );
  expect(legacy).not.toContain("document-crop-viewport");
  expect(legacy).not.toContain("visibility:hidden");
});

test("collapsed crop drawing retains the previous viewport instead of removing it", () => {
  const original = { x: 0.2, y: 0.2, width: 0.5, height: 0.4 };
  expect(drawnCrop({ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.8 }, original)).toEqual(
    original,
  );
  expect(drawnCrop({ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.1 }, original)).toEqual(
    original,
  );
  expect(drawnCrop({ x: 0.7, y: 0.8 }, { x: 0.2, y: 0.3 }, original)).toEqual({
    x: 0.2,
    y: 0.3,
    width: 0.49999999999999994,
    height: 0.5,
  });
});
