import { expect, test } from 'bun:test';
import * as shared from './index';
const scope={contentId:'01K6C0B4B6RKFZC8H4WDE8GJXY',linkId:'01K6C0B4B6RKFZC8H4WDE8GJXZ'};
test('Demo preview classifier accepts only its exact canonical private shell path',()=>{
 expect(typeof shared.parseDemoPreviewPath).toBe('function');
 const path=`/_preview/demos/${scope.contentId}/links/${scope.linkId}`;
 expect(shared.demoPreviewPath(scope)).toBe(path);expect(shared.parseDemoPreviewPath(path)).toEqual(scope);
 for(const invalid of [path+'/',path+'\n',path+'?embed=1',path+'/editor',path.toLowerCase(),path.replace('01K','81K'),path.replace('/links/','/links/%30'),'/api'+path,path.replace('/demos/','/documents/')])expect(shared.parseDemoPreviewPath(invalid)).toBeNull();
 for(const contentId of ['../other',scope.contentId+'\n',scope.contentId.toLowerCase()])expect(()=>shared.demoPreviewPath({...scope,contentId})).toThrow();
 expect(shared.parseDocumentPreviewPath(path)).toBeNull();
});
