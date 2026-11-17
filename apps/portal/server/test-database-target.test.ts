import {expect,test} from 'bun:test';
import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';

test('fixture targets require a distinct bounded disposable database name',()=>{
 for(const path of ['/ossie_e2e_run_20261117','/ossie_e2e_a',`/ossie_e2e_${'a'.repeat(53)}`])expect(isDedicatedTestDatabasePath(path)).toBe(true);
 for(const path of ['/ossie_rebuild','/postgres','/ossie','/ossie_e2e_',`/ossie_e2e_${'a'.repeat(54)}`,'/ossie_e2e_a/b','/ossie_e2e_../ossie_rebuild','/ossie_e2e_%61','/ossie_e2e_a?options=unsafe','/ossie_e2e_A'])expect(isDedicatedTestDatabasePath(path)).toBe(false);
});

test('nondefault fixture ports require an explicit valid isolated loopback target',()=>{
 const target='postgres://test:local@127.0.0.1:55439/ossie_e2e_run_20261117';
 expect(isDedicatedTestDatabasePort('55439',target)).toBe(true);
 expect(isDedicatedTestDatabasePort('5432',target)).toBe(false);
 expect(isDedicatedTestDatabasePort('',target)).toBe(false);
 expect(isDedicatedTestDatabasePort('5432','')).toBe(true);
 expect(isDedicatedTestDatabasePort('','')).toBe(true);
 expect(isDedicatedTestDatabasePort('55439','')).toBe(false);
 for(const invalid of ['invalid',target.replace('127.0.0.1','example.test'),target.replace('ossie_e2e_run_20261117','ossie_rebuild'),target+'?options=unsafe',target+'#fragment',target.replace('postgres:','https:')])expect(isDedicatedTestDatabasePort('55439',invalid)).toBe(false);
 for(const port of ['0','65536','NaN','-1','54.2'])expect(isDedicatedTestDatabasePort(port,target)).toBe(false);
});
