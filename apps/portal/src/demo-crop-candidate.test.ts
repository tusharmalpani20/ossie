import { expect, test } from 'bun:test';
import { demoCropFields, demoCropFromFields } from './demo-crop-candidate';
const source = {width:1440,height:900};

test('precise Crop percentages map the independently reviewed source rectangle without mutating fields', () => {
  const fields={x:'30',y:'10',width:'60',height:'75'};
  expect(demoCropFromFields(fields,source)).toEqual({crop:{x:.3,y:.1,width:.6,height:.75},invalid:{}});
  expect(fields).toEqual({x:'30',y:'10',width:'60',height:'75'});
});

test('viewing and editing another coordinate preserves literal original precision and Clear absence', () => {
  const original={x:.1,y:.2,width:1/3,height:.5};
  const fields=demoCropFields(original);
  expect(demoCropFromFields(fields,source,original).crop).toEqual(original);
  fields.x='15';
  const result=demoCropFromFields(fields,source,original);
  expect(result.crop).toEqual({...original,x:.15});
  expect(original).toEqual({x:.1,y:.2,width:1/3,height:.5});
  expect(demoCropFromFields(demoCropFields(null),source,null)).toEqual({crop:null,invalid:{}});
  expect(demoCropFromFields({x:'0',y:'0',width:'99',height:'100'},source,null).crop).toEqual({x:0,y:0,width:.99,height:1});
});

test('invalid percentages, out-of-source pairs and unpreviewable geometry name the repair fields', () => {
  for(const [key,value] of [['x',''],['y','Infinity'],['width','0x10'],['height','-1'],['x','100'],['width','0']] as const){
    const fields={x:'30',y:'10',width:'60',height:'75',[key]:value};
    const result=demoCropFromFields(fields,source);
    expect(result.crop).toBeNull();expect(result.invalid[key]).toBeTruthy();
  }
  expect(demoCropFromFields({x:'70',y:'60',width:'40',height:'50'},source).invalid).toEqual({width:'Keep left plus width at or below 100%.',height:'Keep top plus height at or below 100%.'});
  const tiny=demoCropFromFields({x:'0',y:'0',width:'1e-308',height:'1e-308'},source);
  expect(tiny.crop).toBeNull();expect(tiny.invalid.width).toBeTruthy();expect(tiny.invalid.height).toBeTruthy();
});
