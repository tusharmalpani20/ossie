import {expect,test} from 'bun:test';
import {fileURLToPath} from 'node:url';
const harness=fileURLToPath(new URL('./capture-retake-background-harness.ts',import.meta.url));
for(const scenario of ['late-arm-new-epoch','final-arm-auth','final-arm-scope','stale-arm-recording','arm-recording','choose','cancel-recording','cancel-png','sender','arguments','scope','record','arm-restart','copied','final-auth','final-record','final-scope'])test(`production retake broker ${scenario}`,async()=>{
 const child=Bun.spawn([process.execPath,harness,scenario],{stdout:'pipe',stderr:'pipe'});const[out,err,exit]=await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited]);expect(err).toBe('');expect(exit).toBe(0);expect(JSON.parse(out)).toEqual({passed:true,scenario});
},10000);
