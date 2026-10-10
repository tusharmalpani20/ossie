import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import * as Y from "yjs";
import { getDocumentBody, insertDocumentText } from "@ossie/shared";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { IncomingMessage, OutgoingMessage } from "@hocuspocus/server";
import { createCollaboration } from "./collaboration";
import { acquireCollaborationLease } from "./collaboration-lease";
import { createHttpFixture, type Client } from "./http-test-fixture";

const fixture = createHttpFixture();
let collaboration: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
const providers: { provider: HocuspocusProvider; websocket: HocuspocusProviderWebsocket; doc: Y.Doc }[] = [];
// Bun accepts request headers in its native client constructor; the shared DOM
// declaration only describes browser subprotocols. Keep that cast at this edge.
const BunSocket = WebSocket as unknown as new (url: string, options: { headers: Record<string,string> }) => WebSocket;
beforeAll(async () => {
  await fixture.setup(); collaboration = await createCollaboration(fixture.db, fixture.origin);
  server = Bun.serve({ port: 0, websocket: collaboration.adapter.websocket, fetch(request, server) { return collaboration.adapter.handleUpgrade(request, server); } });
});
afterAll(async () => { for (const client of providers) { client.provider.destroy(); client.websocket.destroy(); client.doc.destroy(); } await collaboration?.close(); server?.stop(true); await fixture.teardown(); });
async function waitFor(check: () => boolean | Promise<boolean>, label: string, maximum = 4000) {
  const deadline = Date.now() + maximum;
  while (Date.now() < deadline) { if (await check()) return; await Bun.sleep(10); }
  throw new Error(`Timed out: ${label}`);
}
async function setup(label: string) {
  const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label });
  const content = await fixture.request(`/api/projects/${project.data.project.id}/contents`, actor.client, { operationId: crypto.randomUUID(), kind: "document", title: "Original", summary: "Initial" });
  expect(content.status).toBe(201);
  const other = await fixture.signup(`${label}-member`);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${other.userId},'member')`;
  expect((await fixture.request(`/api/projects/${project.data.project.id}/members`, actor.client, { userId: other.userId })).status).toBe(200);
  return { actor, other, org, projectId: project.data.project.id as string, id: content.data.content.id as string };
}
function connect(client: Client, id: string, name = `draft:${id}:1`, flushDelay: false | number = false) {
  let socket!: WebSocket;
  let closed = false;
  class AuthenticatedSocket extends BunSocket {
    constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); socket = this; }
  }
  const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace('http:', 'ws:')}/api/collaboration/${id}/1`, WebSocketPolyfill: AuthenticatedSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false,
    onClose: () => { closed = true; websocket.disconnect(); } });
  const doc = new Y.Doc();
  const provider = new HocuspocusProvider({ websocketProvider: websocket, name, document: doc, token: "", flushDelay, onClose: () => { closed = true; websocket.disconnect(); } });
  provider.attach();
  const result = { provider, websocket, doc, socket: () => socket, closed: () => closed }; providers.push(result); return result;
}
const label = (doc: Y.Doc, field: string) => (doc.getMap("draft").get(field) as Y.Text)?.toString();
function change(doc: Y.Doc, field: string, value: string) {
  const text = doc.getMap("draft").get(field) as Y.Text;
  doc.transact(() => { text.delete(0, text.length); text.insert(0, value); });
}
async function synced(client: ReturnType<typeof connect>) { await waitFor(() => client.provider.isSynced && !client.provider.hasUnsyncedChanges, "provider sync"); }
async function destroy(...clients: ReturnType<typeof connect>[]) { for (const client of clients) { client.provider.destroy(); client.websocket.destroy(); client.doc.destroy(); } await Bun.sleep(20); }

test("actual providers commit two actors' independent edits before saved ACK, converge and reload durable state", async () => {
  const s = await setup("ws-actors"), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
  try {
    await synced(a); await synced(b);
    change(a.doc, "title", "Actor A title"); change(b.doc, "summary", "Actor B summary");
    await waitFor(() => !a.provider.hasUnsyncedChanges && !b.provider.hasUnsyncedChanges && label(a.doc, "summary") === "Actor B summary" && label(b.doc, "title") === "Actor A title", "converged committed edits");
    const stored = (await fixture.request(`/api/contents/${s.id}`, s.actor.client)).data;
    expect(stored.draft).toMatchObject({ title: "Actor A title", summary: "Actor B summary" }); expect(stored.content.revision).toBe(3);
    const history = await fixture.db`SELECT actor_id::text FROM content_history WHERE content_id=${s.id} AND revision>1 ORDER BY revision`;
    expect(history.map((row: { actor_id: string }) => row.actor_id).sort()).toEqual([s.actor.userId, s.other.userId].sort());
    await destroy(a,b);
    const reloaded = connect(s.actor.client, s.id); try { await synced(reloaded); expect(label(reloaded.doc, "title")).toBe("Actor A title"); expect(label(reloaded.doc, "summary")).toBe("Actor B summary"); } finally { await destroy(reloaded); }
  } finally { await destroy(a,b); }
});

test("provider fixed-window batching persists one actor group and balances explicit flush and exact replay", async () => {
  const s = await setup("ws-batching"), a = connect(s.actor.client,s.id,`draft:${s.id}:1`,500), b = connect(s.other.client,s.id);
  try {
    await synced(a); await synced(b);
    const frames: Uint8Array[] = [], pendingCounts: number[] = [];
    a.provider.on("outgoingMessage",({message}: {message:{toUint8Array():Uint8Array}})=>{
      const bytes = message.toUint8Array(), parsed = new IncomingMessage(bytes);
      parsed.readVarString();
      if(parsed.readVarUint()===0 && parsed.readVarUint()===2)frames.push(bytes.slice());
    });
    a.provider.on("unsyncedChanges",({number}: {number:number})=>pendingCounts.push(number));
    change(a.doc,"title","First proposal"); change(a.doc,"title","Second proposal"); change(a.doc,"title","Final grouped proposal");
    expect(a.provider.hasUnsyncedChanges).toBe(true); expect(a.provider.unsyncedChanges).toBe(1);
    expect(frames).toHaveLength(0); expect(label(b.doc,"title")).toBe("Original");
    await Bun.sleep(50);
    expect(a.provider.hasUnsyncedChanges).toBe(true); expect(frames).toHaveLength(0);
    await waitFor(()=>!a.provider.hasUnsyncedChanges && label(b.doc,"title")==="Final grouped proposal","fixed-window batch commit and ACK");
    expect(frames).toHaveLength(1); expect(a.provider.unsyncedChanges).toBe(0);
    const groupedHistory = await fixture.db`SELECT actor_id::text FROM content_history WHERE content_id=${s.id} AND revision>1`;
    const groupedAudit = await fixture.db`SELECT actor_id::text FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.edited'`;
    expect(groupedHistory.map((row:{actor_id:string})=>row.actor_id)).toEqual([s.actor.userId]);
    expect(groupedAudit.map((row:{actor_id:string})=>row.actor_id)).toEqual([s.actor.userId]);
    // Remote updates are not swept into this actor's next buffered save.
    change(b.doc,"summary","Independent second actor");
    await waitFor(()=>!b.provider.hasUnsyncedChanges && label(a.doc,"summary")==="Independent second actor","independent remote actor commit");
    expect(frames).toHaveLength(1);
    change(a.doc,"title","Explicit boundary flush"); expect(a.provider.hasUnsyncedChanges).toBe(true);
    a.provider.flushPendingUpdates(); a.provider.flushPendingUpdates();
    expect(frames).toHaveLength(2);
    await waitFor(()=>!a.provider.hasUnsyncedChanges && label(b.doc,"title")==="Explicit boundary flush","explicit flush balanced ACK");
    expect(a.provider.unsyncedChanges).toBe(0); expect(pendingCounts.every(number=>number>=0)).toBe(true);
    const histories = await fixture.db`SELECT actor_id::text FROM content_history WHERE content_id=${s.id} AND revision>1 ORDER BY revision`;
    expect(histories).toEqual([{actor_id:s.actor.userId},{actor_id:s.other.userId},{actor_id:s.actor.userId}]);
    // Replay the actual first wire frame, preserving every grouped struct and
    // delete set. Its ACK cannot create another audit/history or negative count.
    let replayACK = false;
    const observe = (event: MessageEvent) => { const parsed = new IncomingMessage(new Uint8Array(event.data)); parsed.readVarString(); if(parsed.readVarUint()===8 && parsed.readVarUint()===1)replayACK=true; };
    a.socket().addEventListener("message",observe);
    try { a.socket().send(frames[0]!); await waitFor(()=>replayACK,"exact grouped frame replay ACK"); }
    finally { a.socket().removeEventListener("message",observe); }
    expect(a.provider.unsyncedChanges).toBe(0);
    expect(await fixture.db`SELECT id FROM content_history WHERE content_id=${s.id}`).toHaveLength(4);
    expect(await fixture.db`SELECT id FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.edited'`).toHaveLength(3);
    const detail = (await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data;
    expect(detail.content.revision).toBe(4); expect(detail.draft).toMatchObject({title:"Explicit boundary flush",summary:"Independent second actor"});
  } finally { await destroy(a,b); }
});

test("published async beforeSync blocks room apply and saved ACK until the database transaction can commit", async () => {
  const s = await setup("ws-commit-gate"), a = connect(s.actor.client,s.id), b = connect(s.other.client,s.id);
  try {
    await synced(a); await synced(b);
    let release!: () => void, acquired!: () => void;
    const ready = new Promise<void>(r => { acquired = r; }), gate = new Promise<void>(r => { release = r; });
    const holder = fixture.db.begin(async tx => { await tx`SELECT id FROM contents WHERE id=${s.id} FOR UPDATE`; acquired(); await gate; });
    await ready;
    try { change(a.doc,"title","Held private title"); await Bun.sleep(100); expect(a.provider.hasUnsyncedChanges).toBe(true); expect(label(b.doc,"title")).toBe("Original"); }
    finally { release(); await holder; }
    await waitFor(() => !a.provider.hasUnsyncedChanges && label(b.doc,"title")==="Held private title","commit then apply and ACK");
    expect((await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data.draft.title).toBe("Held private title");
  } finally { await destroy(a,b); }
});

async function rejectedUpgrade(path: string, headers: Record<string,string>) {
  return new Promise<{ opened: boolean; messages: number }>((resolve,reject) => {
    let opened = false, messages = 0;
    const socket = new BunSocket(`${server.url.origin.replace('http:','ws:')}${path}`, { headers });
    const timeout = setTimeout(() => { socket.close(); reject(new Error("Denied upgrade did not close")); },2000);
    socket.onopen = () => { opened = true; socket.close(); };
    socket.onmessage = () => { messages++; };
    const done = () => { clearTimeout(timeout); resolve({ opened,messages }); };
    socket.onerror = done; socket.onclose = done;
  });
}
test("unauthenticated, cross-origin, foreign, stale generation and extension-only requests reject before room data", async () => {
  const s = await setup("ws-denials"), foreign = await fixture.signup("ws-foreign");
  const path = `/api/collaboration/${s.id}/1`;
  // Issue a real independent extension session; neither its Bearer header nor
  // disguising its credential as a portal cookie may enter a room.
  const credential = randomBytes(32).toString("base64url"), verifier = randomBytes(32).toString("base64url"), code = randomBytes(32).toString("base64url");
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  expect((await fixture.request("/api/extension/authorizations",s.actor.client,{ instanceId,operationId:crypto.randomUUID(),code,
    codeChallenge:createHash("sha256").update(verifier).digest("base64url"),credentialDigest:createHash("sha256").update(credential).digest("hex") })).status).toBe(201);
  const exchange = await fetch(`${fixture.origin}/api/extension/session/exchange`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({instanceId,code,codeVerifier:verifier,credential})});
  expect(exchange.status).toBe(201); await exchange.arrayBuffer();
  const denials: Record<string,string>[] = [{origin:fixture.origin},{origin:"https://foreign.test",cookie:s.actor.client.cookie},{origin:fixture.origin,cookie:foreign.client.cookie},
    {origin:fixture.origin,authorization:`Bearer ${credential}`},{origin:fixture.origin,cookie:`ossie_session=${credential}`}];
  for (const headers of denials) {
    expect(await rejectedUpgrade(path,headers)).toEqual({opened:false,messages:0});
  }
  expect(await rejectedUpgrade(`/api/collaboration/${s.id}/2`,{origin:fixture.origin,cookie:s.actor.client.cookie})).toEqual({opened:false,messages:0});
  const wrong = connect(s.actor.client,s.id,`draft:${s.id}:2`);
  try { await waitFor(wrong.closed,"wrong protocol room closed"); expect(wrong.doc.share.size).toBe(0); }
  finally { await destroy(wrong); }
  expect(await fixture.db`SELECT id FROM content_history WHERE content_id=${s.id}`).toHaveLength(1);
});

test("schema-invalid raw update cannot apply to another client, receive saved ACK or persist", async () => {
  const s = await setup("ws-invalid"), a = connect(s.actor.client,s.id), b = connect(s.other.client,s.id);
  try {
    await synced(a); await synced(b);
    const scratch = new Y.Doc(); Y.applyUpdate(scratch,Y.encodeStateAsUpdate(a.doc)); const vector = Y.encodeStateVector(scratch);
    scratch.getMap("draft").set("cover","invalid"); const update = Y.encodeStateAsUpdate(scratch,vector); scratch.destroy();
    let savedACK = false;
    a.socket().addEventListener("message",event => {
      // Protocol sync status is opcode8 followed by1; decode through the
      // actual Hocuspocus public message reader, not an implementation mock.
      const frame = new IncomingMessage(new Uint8Array(event.data)); frame.readVarString();
      if (frame.readVarUint()===8 && frame.readVarUint()===1) savedACK=true;
    });
    a.socket().send(new OutgoingMessage(`draft:${s.id}:1`).createSyncMessage().writeUpdate(update).toUint8Array());
    await waitFor(a.closed,"invalid update denied"); await Bun.sleep(50);
    expect(savedACK).toBe(false); expect(b.doc.getMap("draft").get("cover")).toBeNull();
    expect((await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data.content.revision).toBe(1);
    // The failed message must release the room queue for a legitimate editor.
    change(b.doc,"summary","Still editable"); await waitFor(()=>!b.provider.hasUnsyncedChanges,"room recovered after invalid update");
    expect((await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data.draft.summary).toBe("Still editable");
  } finally { await destroy(a,b); }
});

test("audit failure closes writer without broadcast or ACK and preserves the committed room", async () => {
  const s = await setup("ws-rollback"), a = connect(s.actor.client,s.id), b = connect(s.other.client,s.id);
  try {
    await synced(a); await synced(b);
    let acknowledged = false;
    a.provider.on("unsyncedChanges",({number}: {number:number})=>{if(number===0)acknowledged=true;});
    await fixture.db.unsafe(`CREATE FUNCTION reject_ws_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.edited' THEN RAISE EXCEPTION 'Synthetic failure'; END IF; RETURN NEW; END $$`);
    await fixture.db.unsafe(`CREATE TRIGGER reject_ws_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_ws_audit()`);
    try { change(a.doc,"title","Must never broadcast"); await waitFor(a.closed,"failed audit writer closed"); expect(label(b.doc,"title")).toBe("Original"); expect(acknowledged).toBe(false); }
    finally { await fixture.db.unsafe(`DROP TRIGGER reject_ws_audit ON audit_events`); await fixture.db.unsafe(`DROP FUNCTION reject_ws_audit()`); }
    expect((await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data.draft.title).toBe("Original");
    expect(await fixture.db`SELECT id FROM content_history WHERE content_id=${s.id}`).toHaveLength(1);
    change(b.doc,"summary","Recovered after rollback"); await waitFor(()=>!b.provider.hasUnsyncedChanges,"room queue after audit failure");
  } finally { await destroy(a,b); }
});

test("revoked idle recipient receives no private edit while the authorized editor commits", async () => {
  const s = await setup("ws-revoked"), a = connect(s.actor.client,s.id), b = connect(s.other.client,s.id);
  try {
    await synced(a); await synced(b);
    await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
    change(a.doc,"title","Private after revocation");
    await waitFor(()=>!a.provider.hasUnsyncedChanges && b.closed(),"fresh outgoing recipient denial");
    expect(label(b.doc,"title")).toBe("Original");
    expect((await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data.draft.title).toBe("Private after revocation");
    expect((await fixture.request(`/api/contents/${s.id}`,s.other.client)).status).toBe(404);
  } finally { await destroy(a,b); }
});

test("database advisory ownership refuses a second collaboration owner", async () => {
  let lost = false; const second = await acquireCollaborationLease(fixture.db,()=>{lost=true;});
  expect(second).toBeNull(); expect(lost).toBe(false);
});

test("presence stamps authenticated identity and rejects another peer's awareness client impersonation", async () => {
  const s = await setup("ws-presence"), a = connect(s.actor.client,s.id), b = connect(s.other.client,s.id);
  try {
    await synced(a); await synced(b);
    a.provider.awareness!.setLocalState({user:{id:s.other.userId,name:"Impersonated private name"},field:"root:title",unknown:"private"});
    b.provider.awareness!.setLocalState({user:{id:s.actor.userId,name:"Forged"},field:"root:summary"});
    await waitFor(()=>b.provider.awareness!.getStates().get(a.doc.clientID)?.field==="root:title" && a.provider.awareness!.getStates().get(b.doc.clientID)?.field==="root:summary","server-stamped awareness");
    expect(b.provider.awareness!.getStates().get(a.doc.clientID)).toEqual({user:{id:s.actor.userId,name:"ws-presence",color:expect.stringMatching(/^#[0-9a-f]{6}$/i)},field:"root:title",cursor:null});
    expect(a.provider.awareness!.getStates().get(b.doc.clientID)).toEqual({user:{id:s.other.userId,name:"ws-presence-member",color:expect.stringMatching(/^#[0-9a-f]{6}$/i)},field:"root:summary",cursor:null});
    // Send the real other peer's awareness encoding from the wrong connection.
    const prior = structuredClone(b.provider.awareness!.getLocalState());
    a.socket().send(new OutgoingMessage(`draft:${s.id}:1`).createAwarenessUpdateMessage(b.provider.awareness!,[b.doc.clientID]).toUint8Array());
    await waitFor(a.closed,"impersonating peer denied");
    expect(b.provider.awareness!.getLocalState()).toEqual(prior);
    change(b.doc,"summary","Authorized after impersonation rejection");
    await waitFor(()=>!b.provider.hasUnsyncedChanges,"legitimate presence peer still edits");
    expect((await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data.draft.summary).toBe("Authorized after impersonation rejection");
  } finally { await destroy(a,b); }
});

async function presencePersistence(id: string) {
  return {
    revision: (await fixture.db`SELECT revision FROM contents WHERE id=${id}`)[0].revision as number,
    audits: (await fixture.db`SELECT id FROM audit_events WHERE target_id=${id}`).length,
    history: (await fixture.db`SELECT id FROM content_history WHERE content_id=${id}`).length,
  };
}
async function nestedPresenceBody(a: ReturnType<typeof connect>, b: ReturnType<typeof connect>) {
  const sectionId = (a.doc.getMap("draft").get("sectionOrder") as Y.Array<string>).get(0);
  let id = "";
  a.doc.transact(() => {
    id = insertDocumentText(a.doc,{sectionId,beforeBlockId:null},{});
    const paragraph = getDocumentBody(a.doc,id).get(0) as Y.XmlElement, text = new Y.XmlText();
    text.insert(0,"Caret text"); paragraph.insert(0,[text]);
  });
  await waitFor(()=>!a.provider.hasUnsyncedChanges && (b.doc.getMap("draft").get("blocks") as Y.Map<unknown>).has(id),"nested cursor body committed");
  const text = (getDocumentBody(a.doc,id).get(0) as Y.XmlElement).get(0) as Y.XmlText;
  return { id, text, cursor: {
    anchor:Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text,1,0)),
    head:Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text,6,-1)),
  } };
}

test("real nested-body selections forward server identity/color, clear and disappear without durable edits", async () => {
  const s = await setup("ws-body-caret"), a = connect(s.actor.client,s.id), b = connect(s.other.client,s.id);
  try {
    await synced(a); await synced(b);
    const body = await nestedPresenceBody(a,b), before = await presencePersistence(s.id);
    a.provider.awareness!.setLocalState({user:{id:s.other.userId,name:"<img src=x onerror=evil>",color:"red;position:fixed",style:"unsafe"},field:`body:${body.id}`,cursor:body.cursor,style:"background:url(https://foreign.test)"});
    await waitFor(()=>b.provider.awareness!.getStates().get(a.doc.clientID)?.cursor?.head,"forwarded nested caret selection");
    const forwarded = b.provider.awareness!.getStates().get(a.doc.clientID)!;
    expect(forwarded).toEqual({user:{id:s.actor.userId,name:"ws-body-caret",color:expect.stringMatching(/^#[0-9a-f]{6}$/i)},field:`body:${body.id}`,cursor:body.cursor});
    const anchor = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(forwarded.cursor.anchor),b.doc);
    const head = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(forwarded.cursor.head),b.doc);
    expect(anchor?.index).toBe(1); expect(head?.index).toBe(6);
    expect(anchor?.type).toBe((getDocumentBody(b.doc,body.id).get(0) as Y.XmlElement).get(0));
    expect(await presencePersistence(s.id)).toEqual(before);
    a.provider.awareness!.setLocalStateField("cursor",null);
    await waitFor(()=>b.provider.awareness!.getStates().get(a.doc.clientID)?.cursor===null,"null cursor clears selection");
    expect(b.provider.awareness!.getStates().get(a.doc.clientID)!.user.color).toBe(forwarded.user.color);
    a.provider.awareness!.setLocalStateField("cursor",body.cursor);
    await waitFor(()=>!!b.provider.awareness!.getStates().get(a.doc.clientID)?.cursor,"cursor restored");
    a.provider.awareness!.setLocalState(null);
    await waitFor(()=>!b.provider.awareness!.getStates().has(a.doc.clientID),"null awareness clears presence");
    a.provider.awareness!.setLocalState({field:`body:${body.id}`,cursor:body.cursor});
    await waitFor(()=>!!b.provider.awareness!.getStates().get(a.doc.clientID)?.cursor,"presence restored before disconnect");
    a.websocket.disconnect();
    await waitFor(a.closed,"writer websocket closed");
    await waitFor(()=>!b.provider.awareness!.getStates().has(a.doc.clientID),"disconnected caret removed");
    expect(await presencePersistence(s.id)).toEqual(before);
  } finally { await destroy(a,b); }
});

test("malformed relative selections close the writer without peer forwarding or durable changes", async () => {
  const s = await setup("ws-bad-caret"), receiver = connect(s.other.client,s.id);
  const position = {type:{client:1,clock:0},item:null,assoc:0};
  const invalid = [
    [], {anchor:position}, {anchor:position,head:position,style:"unsafe"},
    {anchor:{...position,type:null},head:position},
    {anchor:{...position,type:{client:0x100000000,clock:0}},head:position},
    {anchor:{...position,type:{client:1,clock:-1}},head:position},
    {anchor:{...position,type:{client:1,clock:.5}},head:position},
    {anchor:{...position,item:{client:1,clock:Number.MAX_SAFE_INTEGER+1}},head:position},
    {anchor:{...position,assoc:2},head:position},
    {anchor:{...position,tname:"draft"},head:position},
    {anchor:{...position,unknown:"hidden"},head:position},
  ];
  try {
    await synced(receiver); const before = await presencePersistence(s.id);
    for (const cursor of invalid) {
      const writer = connect(s.actor.client,s.id);
      try {
        await synced(writer);
        let invalidForwarded = false;
        const observe = () => { if(receiver.provider.awareness!.getStates().get(writer.doc.clientID)?.cursor!=null)invalidForwarded=true; };
        receiver.provider.awareness!.on("update",observe);
        try {
          writer.provider.awareness!.setLocalState({field:"root:title",cursor});
          await waitFor(writer.closed,"malformed relative cursor denied");
          await waitFor(()=>!receiver.provider.awareness!.getStates().has(writer.doc.clientID),"malformed writer presence removed");
          expect(invalidForwarded).toBe(false);
          expect(await presencePersistence(s.id)).toEqual(before);
        } finally { receiver.provider.awareness!.off("update",observe); }
      } finally { await destroy(writer); }
    }
  } finally { await destroy(receiver); }
},15000);

test("concurrent authorized upgrades retain at most 128 live connections and recover capacity after closing", async () => {
  const s = await setup("ws-connection-cap");
  const sockets: WebSocket[] = [];
  const url = `${server.url.origin.replace('http:','ws:')}/api/collaboration/${s.id}/1`;
  let refused = 0;
  function open() {
    return new Promise<void>((resolve,reject) => {
      const socket = new BunSocket(url,{headers:{origin:fixture.origin,cookie:s.actor.client.cookie}}); sockets.push(socket);
      const timeout = setTimeout(()=>reject(new Error("Connection-cap fixture upgrade timed out")),5000);
      socket.onopen = () => { clearTimeout(timeout); resolve(); };
      socket.onerror = () => { refused++; clearTimeout(timeout); resolve(); };
      socket.onclose = event => { if(event.code===1013)refused++; clearTimeout(timeout); resolve(); };
    });
  }
  try {
    // These real sockets deliberately stay before provider authentication. That
    // is precisely the resource window the global accepted-connection cap bounds.
    await Promise.all(Array.from({length:120},open));
    expect(sockets.filter(socket=>socket.readyState===WebSocket.OPEN)).toHaveLength(120);
    // Async upgrade hooks can all observe 120; the synchronous open admission
    // check must still reject the excess when this burst actually opens.
    await Promise.all(Array.from({length:20},open));
    await waitFor(()=>refused>=12,"excess concurrent upgrades rejected");
    expect(sockets.filter(socket=>socket.readyState===WebSocket.OPEN)).toHaveLength(128);
    expect(await fixture.db`SELECT id FROM content_history WHERE content_id=${s.id}`).toHaveLength(1);
  } finally {
    for(const socket of sockets)socket.close();
    await waitFor(()=>sockets.every(socket=>socket.readyState===WebSocket.CLOSED),"connection cap fixture cleanup");
  }
  const healthy = connect(s.actor.client,s.id);
  try { await synced(healthy); expect(label(healthy.doc,"title")).toBe("Original"); }
  finally { await destroy(healthy); }
},10000);

test("pinned owner backend loss fails closed and permits an explicit new owner", async () => {
  // Run last: release the shared transport owner before testing its lease alone.
  await collaboration.close();
  let losses = 0; const lease = await acquireCollaborationLease(fixture.db,()=>{losses++;}); expect(lease).not.toBeNull();
  try {
    await lease!.check();
    // pg_locks spans the cluster; never target another database's running app.
    const owner = (await fixture.db`SELECT pid FROM pg_locks WHERE database=(SELECT oid FROM pg_database WHERE datname=current_database()) AND locktype='advisory' AND classid=0 AND objid=752063402 AND objsubid=1 AND granted`)[0];
    expect(owner).toBeDefined(); await fixture.db`SELECT pg_terminate_backend(${owner.pid})`;
    await expect(lease!.check()).rejects.toThrow("temporarily unavailable"); expect(lease!.active).toBe(false); expect(losses).toBe(1);
    await expect(lease!.check()).rejects.toThrow("temporarily unavailable"); expect(losses).toBe(1);
  } finally { await lease?.close(); }
  const replacement = await acquireCollaborationLease(fixture.db,()=>{});
  expect(replacement).not.toBeNull(); try { await replacement!.check(); expect(replacement!.active).toBe(true); } finally { await replacement?.close(); }
});
