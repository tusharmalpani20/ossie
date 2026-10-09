import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DemoScreenshotScreen } from '@ossie/shared';
import { DemoCropConsequences } from './DemoCropConsequences';
import { DemoCropOverlays } from './DemoCropOverlays';
const crop={x:.25,y:.25,width:.5,height:.4};
const screen:DemoScreenshotScreen={id:'screen',assetId:'asset',title:'Source',altText:'Source',width:800,height:600,fit:'contain',overlays:[
  {id:'inside',type:'cta',trigger:'click',enabled:true,title:'Inside CTA',accessibleText:'Inside CTA',style:'primary',destination:{type:'finish'},rect:{x:.3,y:.3,width:.2,height:.1}},
  {id:'partial',type:'highlight',enabled:true,tooltip:'',title:'Partial Highlight',style:'outline',color:'primary',intensity:'medium',rect:{x:.6,y:.48,width:.3,height:.12}},
  {id:'edge',type:'text',enabled:true,title:'Edge Note',rect:{x:.75,y:.4,width:.2,height:.2},body:{type:'doc',content:[]}},
  {id:'outside',type:'guide',trigger:'click',enabled:true,title:'Outside Guide',accessibleText:'Outside Guide',body:'Retained',point:{x:.1,y:.1},destination:{type:'finish'}},
]};
test('comparison consequences distinguish literal inside, clipped and edge-excluded rectangles without rounding false positives',()=>{
  const original=structuredClone(screen),html=renderToStaticMarkup(<DemoCropConsequences screen={screen} crop={crop}/>);
  expect(html).toContain('“Inside CTA”: Inside this viewport.');
  expect(html).toContain('“Partial Highlight”: Partly clipped by this viewport.');
  expect(html).toContain('“Edge Note”: Outside this viewport.');
  expect(html).toContain('Outside this crop; correct it before Publish.');
  expect(screen).toEqual(original);
  const full=renderToStaticMarkup(<DemoCropConsequences screen={screen} crop={null}/>);
  expect(full).not.toContain('Outside this');expect(full).not.toContain('Partly clipped');
});
test('readonly comparison retains the original plane and full rectangle while excluding edge-only content under an inert ancestor',()=>{
  const html=renderToStaticMarkup(<DemoCropOverlays screen={screen} crop={crop}/>);
  expect(html).toContain('inert=""');expect(html).toContain('aria-hidden="true"');expect(html).toContain('data-demo-crop-overlay-plane');
  expect(html).toContain('left:60%');expect(html).toContain('width:30%');
  expect(html).toContain('Inside CTA');expect(html).not.toContain('Edge Note');expect(html).not.toContain('Outside Guide');
  expect(html).not.toContain('href=');
});
