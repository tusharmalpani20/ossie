import {expect,test} from 'bun:test';
import {ctaRectPercentages,parseCtaRectPercentages} from './demo-cta-save-input';
const original={x:.12345678901234567,y:.2,width:.3,height:.15};
test('untouched percentages retain exact canonical coordinates without rounding',()=>{
 expect(parseCtaRectPercentages(ctaRectPercentages(original),original)).toEqual({rect:original,errors:{}});
});
test('edited percentage coordinates become one valid coupled rectangle',()=>{
 expect(parseCtaRectPercentages({x:'20',y:'.5',width:'40.25',height:'25'},original)).toEqual({rect:{x:.2,y:.005,width:.4025,height:.25},errors:{}});
});
test('empty, nonfinite and nonnumeric strings stay invalid rather than coercing to zero',()=>{
 for(const value of ['', ' ', 'Infinity','NaN','0x10','1e2','12px'])expect(parseCtaRectPercentages({...ctaRectPercentages(original),x:value},original).errors.x).toBeDefined();
});
test('positive dimensions and source bounds identify the affected numeric fields',()=>{
 expect(parseCtaRectPercentages({x:'90',y:'95',width:'20',height:'10'},original).errors).toEqual({width:'Keep X plus width within 100%.',height:'Keep Y plus height within 100%.'});
 expect(parseCtaRectPercentages({...ctaRectPercentages(original),width:'0',height:'-1'},original).rect).toBeNull();
});

test('untouched very small canonical coordinates remain valid even when their display uses exponent notation',()=>{
 const tiny={x:1e-12,y:0,width:1e-10,height:.2};expect(parseCtaRectPercentages(ctaRectPercentages(tiny),tiny)).toEqual({rect:tiny,errors:{}});
});
