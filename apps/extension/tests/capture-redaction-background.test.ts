import {expect,test} from 'bun:test';
import {fileURLToPath} from 'node:url';
const harness=fileURLToPath(new URL('./capture-redaction-background-harness.ts',import.meta.url));
for(const scenario of ['valid','sender','arguments','scope','record','recovery','null-recovery','http-error','preview','storage-fail','copied','late-auth','late-record','final-auth','final-record','create-final-auth','create-final-record','check-final-auth','check-final-record'])test(`capture redaction production broker ${scenario}`,async()=>{
 const child=Bun.spawn([process.execPath,harness,scenario],{stdout:'pipe',stderr:'pipe'});const[out,err,exit]=await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited]);expect(err).toBe('');expect(exit).toBe(0);expect(JSON.parse(out)).toEqual({passed:true,scenario});
},10000);
