import { afterAll, beforeAll, expect, test } from "bun:test";
import { buildBlankDraft, createId, decodeDraft } from "@ossie/shared";
import { createHttpFixture } from "./http-test-fixture";

const fixture = createHttpFixture();
beforeAll(() => fixture.setup());
afterAll(() => fixture.teardown());
async function setup(label: string) {
  const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const project = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project;
  const result = await fixture.request(`/api/projects/${project.id}/contents`, actor.client, { operationId: crypto.randomUUID(), kind: "demo", title: "Saved Demo", summary: "" });
  expect(result.status).toBe(201);
  return { actor, org, projectId: project.id as string, id: result.data.content.id as string };
}
type Scope = Awaited<ReturnType<typeof setup>>;
async function append(s: Scope, operation: string, changes: object = {}, title = "Historical Demo") {
  const state = buildBlankDraft("demo", title, "Saved summary").state, draft = decodeDraft(state);
  return fixture.db.begin(async tx => {
    const revision = (await tx`SELECT max(revision)::int+1 AS revision FROM content_history WHERE content_id=${s.id}`)[0].revision;
    const audit = (await tx`INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary) VALUES (${s.actor.userId},${s.org},${s.projectId},${s.id},${operation},${JSON.stringify({kind:"demo",changes})}::text::jsonb) RETURNING id::text`)[0].id;
    const history = (await tx`INSERT INTO content_history(content_id,project_id,actor_id,audit_event_id,schema_version,generation,revision,encoded_state,projection) VALUES (${s.id},${s.projectId},${s.actor.userId},${audit},1,1,${revision},${Buffer.from(state)},${JSON.stringify(draft)}::text::jsonb) RETURNING id::text`)[0].id;
    return { id: history as string, audit: audit as string, draft };
  });
}
const history = (s:Scope, query="") => fixture.request(`/api/contents/${s.id}/history${query}`,s.actor.client);
test("Demo history exposes saved Demo creation and decoded immutable detail without changing the Draft", async () => {
  const s = await setup("demo-history-entry");
  const before = await fixture.db`SELECT to_jsonb(d) AS row FROM content_drafts d WHERE content_id=${s.id}`;
  const list = await history(s);
  expect(list.status).toBe(200);
  expect(list.data.content).toMatchObject({id:s.id,projectId:s.projectId,kind:"demo",title:"Saved Demo",revision:1,generation:1});
  expect(list.data.items[0]).toMatchObject({contentTitle:"Saved Demo",label:"Demo created",summary:"Created a blank Demo.",type:"creation"});
  expect(list.data.items[0].documentTitle).toBeUndefined();
  const detail = await fixture.request(`/api/contents/${s.id}/history/${list.data.items[0].id}`,s.actor.client);
  expect(detail.status).toBe(200); expect(detail.data.before).toBeNull(); expect(detail.data.after.kind).toBe("demo");
  expect(JSON.stringify(detail.data)).not.toContain("encodedState");
  expect(await fixture.db`SELECT to_jsonb(d) AS row FROM content_drafts d WHERE content_id=${s.id}`).toEqual(before);
  const raw = await fetch(`${fixture.origin}/api/contents/${s.id}/history`,{headers:{cookie:s.actor.client.cookie}});
  expect(raw.headers.get("cache-control")).toBe("no-store");
});
test("Demo summary search includes positive native fields and Guide lifecycle without searching raw audit data", async () => {
  const s = await setup("demo-history-search");
  const labels = await append(s,"content.draft.edited",{chapterLabels:1,screenLabels:2,guideLabels:0,bodies:0});
  const guide = await append(s,"content.draft.demo_guide_created",{guideTitle:"private raw value"});
  for(const [query,expected] of [["Chapter text edited",[labels.id]],["2 Screen texts edited",[labels.id]],["Guide added",[guide.id]],["Guide text edited",[]],["private raw value",[]]] as const){
    const response = await history(s,`?q=${encodeURIComponent(query)}`); expect(response.status).toBe(200);expect(response.data.items.map((x:{id:string})=>x.id)).toEqual(expected);
  }
  expect((await history(s,"?type=demo-guide-insertion")).data.total).toBe(1);
  expect((await history(s,"?type=section-order")).status).toBe(422);
  expect((await fixture.request(`/api/contents/${s.id}/history/actors`,s.actor.client)).data.items).toEqual([{id:s.actor.userId,name:"demo-history-search",count:3}]);
});
test("Demo detail uses its exact predecessor and rejects another content's point or corrupt linked predecessor", async () => {
  const s=await setup("demo-history-before"), other=await setup("demo-history-other");
  const previous=await append(s,"content.draft.edited",{},"Earlier Demo"), selected=await append(s,"content.draft.edited",{},"Later Demo");
  const response=await fixture.request(`/api/contents/${s.id}/history/${selected.id}`,s.actor.client);
  expect(response.status).toBe(200);expect(response.data.before).toEqual(previous.draft);expect(response.data.after).toEqual(selected.draft);
  expect((await fixture.request(`/api/contents/${other.id}/history/${selected.id}`,other.actor.client)).status).toBe(404);
  await fixture.db`UPDATE audit_events SET target_id=${createId()} WHERE id=${previous.audit}`;
  expect((await fixture.request(`/api/contents/${s.id}/history/${selected.id}`,s.actor.client)).status).toBe(404);
});
test("Demo history authorizes Owner, inherited Admin and direct Member on each read and clears removed/deleted scopes", async () => {
  const s=await setup("demo-history-permission"), member=await fixture.signup("demo-history-member"), admin=await fixture.signup("demo-history-admin"), unrelated=await fixture.signup("demo-history-unrelated"), foreign=await fixture.signup("demo-history-foreign");
  for(const [actor,role] of [[member,"member"],[admin,"admin"],[unrelated,"member"]] as const)
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${s.org},${actor.userId},${role})`;
  await fixture.request(`/api/projects/${s.projectId}/members`,s.actor.client,{userId:member.userId});
  const id=(await history(s)).data.items[0].id;
  for(const suffix of ["","/actors",`/${id}`]){
    const path=`/api/contents/${s.id}/history${suffix}`;
    for(const actor of [s.actor,member,admin])expect((await fixture.request(path,actor.client)).status).toBe(200);
    for(const actor of [unrelated,foreign])expect((await fixture.request(path,actor.client)).status).toBe(404);
    expect((await fixture.request(path)).status).toBe(401);
    expect((await fixture.request(path,{cookie:""},undefined,{Authorization:"Bearer synthetic-extension"})).status).toBe(401);
    expect((await fixture.request(path,s.actor.client,{})).status).toBe(404);
  }
  await fixture.request(`/api/projects/${s.projectId}/members/${member.userId}/remove`,s.actor.client,{});
  expect((await fixture.request(`/api/contents/${s.id}/history/actors`,member.client)).status).toBe(404);
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp(),recovery_deadline=clock_timestamp()+interval '30 days' WHERE id=${s.projectId}`;
  expect((await history(s)).status).toBe(404);
});
test("Demo search covers all pages with deterministic timestamp ties and rejects malformed filters", async () => {
  const s=await setup("demo-history-pages");
  const oldest=await append(s,"content.draft.demo_guide_created",{},"Distinct oldest Demo");
  for(let i=0;i<28;i++)await append(s,"content.draft.demo_screen_moved");
  await fixture.db`UPDATE content_history SET created_at='2026-01-01T00:00:00Z' WHERE content_id=${s.id}`;
  const expected=await fixture.db`SELECT id::text FROM content_history WHERE content_id=${s.id} ORDER BY created_at DESC,id DESC`;
  const first=await history(s),last=await history(s,"?page=999");
  expect(first.data.items.map((x:{id:string})=>x.id)).toEqual(expected.slice(0,25).map((x:{id:string})=>x.id));
  expect(last.data.page).toBe(2);expect(last.data.items.map((x:{id:string})=>x.id)).toEqual(expected.slice(25).map((x:{id:string})=>x.id));
  expect((await history(s,"?q=Distinct%20oldest")).data.items.map((x:{id:string})=>x.id)).toEqual([oldest.id]);
  expect((await history(s,"?pageSize=100&type=demo-screen-order")).data.total).toBe(28);
  for(const query of ["?page=0","?pageSize=26","?type=unknown","?actorId=bad","?q=%00","?page=1&page=2"])
    expect((await history(s,query)).status).toBe(422);
});
test("Demo reads recheck expiry after a lock wait and accept retained generations without mixing kinds", async () => {
  const s=await setup("demo-history-expiry"), previous=await append(s,"content.draft.edited"), selected=await append(s,"content.draft.edited");
  await fixture.db`UPDATE content_history SET generation=2 WHERE id=${selected.id}`;
  expect((await fixture.request(`/api/contents/${s.id}/history/${selected.id}`,s.actor.client)).data.event.generation).toBe(2);
  const document=buildBlankDraft("document","Wrong kind","");
  await fixture.db`UPDATE content_history SET encoded_state=${Buffer.from(document.state)} WHERE id=${previous.id}`;
  expect((await fixture.request(`/api/contents/${s.id}/history/${selected.id}`,s.actor.client)).status).toBe(404);
  await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '300 milliseconds' WHERE user_id=${s.actor.userId}`;
  let pending: ReturnType<typeof history>|undefined;
  await fixture.db.begin(async tx=>{await tx`SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`;pending=history(s);await tx`SELECT pg_sleep(0.5)`;});
  expect((await pending!).status).toBe(401);
});
