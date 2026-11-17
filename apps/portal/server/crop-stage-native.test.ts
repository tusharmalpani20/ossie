import {expect,test} from 'bun:test';
import {nativeCropGesture} from './crop-stage-native';

test('native Crop gesture quantizes painted CSS pixels before deriving an independent source rectangle',()=>{
 const actual=nativeCropGesture({left:10.25,top:20.5,width:200,height:100},{x:.25,y:.25,width:.5,height:.4});
 expect(actual.from).toEqual({x:60,y:46});expect(actual.to).toEqual({x:160,y:86});
 expect(actual.crop).toEqual({x:49.75/200,y:25.5/100,width:100/200,height:40/100});
 expect(()=>nativeCropGesture({left:0,top:0,width:0,height:100},{x:.25,y:.25,width:.5,height:.4})).toThrow();
});
