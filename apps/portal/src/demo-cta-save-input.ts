import type {DemoCtaRect} from '@ossie/shared';
export type CtaRectField=keyof DemoCtaRect;
export type CtaRectInput=Record<CtaRectField,string>;
export const ctaRectFields=['x','y','width','height'] as const;
export const ctaRectPercentages=(rect:DemoCtaRect):CtaRectInput=>({x:String(rect.x*100),y:String(rect.y*100),width:String(rect.width*100),height:String(rect.height*100)});
export function parseCtaRectPercentages(input:CtaRectInput,original:DemoCtaRect):{rect:DemoCtaRect|null;errors:Partial<Record<CtaRectField,string>>}{
 const rect={...original},errors:Partial<Record<CtaRectField,string>>={},initial=ctaRectPercentages(original);
 for(const key of ctaRectFields){
  const text=input[key].trim(),percentage=Number(text);
  if((text!==initial[key]&&!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text))||!Number.isFinite(percentage)||percentage>100||((key==='width'||key==='height')&&percentage<=0))errors[key]=key==='width'||key==='height'?'Enter a percentage greater than 0 and at most 100.':'Enter a percentage from 0 to 100.';
  // Re-reading an untouched display must not change a saved floating-point coordinate.
  else rect[key]=text===initial[key]?original[key]:percentage/100;
 }
 if(!errors.x&&!errors.width&&rect.x+rect.width>1)errors.width='Keep X plus width within 100%.';
 if(!errors.y&&!errors.height&&rect.y+rect.height>1)errors.height='Keep Y plus height within 100%.';
 return {rect:Object.keys(errors).length?null:rect,errors};
}
