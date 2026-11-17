import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHttpFixture } from "./http-test-fixture";
import { runEmailWorkerOnce, type EmailConfiguration } from "./email-delivery";

// Every send in this suite is intercepted; it never contacts Resend.
const config: EmailConfiguration = {
  apiKey: "fake-send-key", from: "Ossie <sender@example.test>",
  publicOrigin: "https://ossie.example", tokenKey: "a".repeat(64),
};
const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_invitation_email", emailConfiguration: config });
const unconfigured = createHttpFixture(undefined, { schemaPrefix: "ossie_invitation_no_email" });
beforeAll(async () => { await fixture.setup(); await unconfigured.setup(); });
afterAll(async () => { await fixture.teardown(); await unconfigured.teardown(); });

test("emailed invitations queue atomically, bind the recipient, and preserve operation recovery without raw links", async () => {
  const admin = await fixture.signup("email-invite-admin");
  const invited = await fixture.signup("email-invite-recipient");
  const outsider = await fixture.signup("email-invite-outsider");
  const org = await fixture.organization(admin.client, "email-invite-team");
  const path = `/api/organizations/${org}/invitations`;
  const operationId = crypto.randomUUID();
  const body = { role: "member", recipientEmail: " EMAIL-INVITE-RECIPIENT@EXAMPLE.TEST ", operationId };
  const created = await fixture.request(path, admin.client, body);
  expect(created.status).toBe(201);
  expect(created.data.url).toBeNull();
  expect(created.data.invitation).toMatchObject({ recipientEmail: "email-invite-recipient@example.test", emailState: "pending", status: "ready" });
  const id = created.data.invitation.id;
  expect((await fixture.db`SELECT id FROM email_messages WHERE invitation_id=${id}`).length).toBe(1);
  const replay = await fixture.request(path, admin.client, body);
  expect(replay.status).toBe(200);
  expect(replay.data.recovered).toBe(true);
  expect(replay.data.url).toBeNull();
  expect((await fixture.request(path, admin.client, { ...body, recipientEmail: "other@example.test" })).status).toBe(409);
  expect((await fixture.db`SELECT id FROM email_messages WHERE invitation_id=${id}`).length).toBe(1);
  expect((await fixture.request(`${path}?q=EMAIL-INVITE-RECIPIENT`, admin.client)).data.total).toBe(1);

  let actionUrl = "";
  await runEmailWorkerOnce(fixture.db, config, async payload => {
    expect(payload.html).toContain('src="cid:ossie-octopus"');
    const image = payload.attachments?.[0];
    expect(image).toMatchObject({ filename: "ossie-octopus.png", content_id: "ossie-octopus", content_type: "image/png" });
    expect(Buffer.from(image!.content, "base64")).toEqual(Buffer.from(await Bun.file(new URL("../../../packages/brand/assets/png/ossie-app-icon-lilac-128.png", import.meta.url)).arrayBuffer()));
    actionUrl = payload.text.match(/https:\/\/ossie\.example\/invitations\/[^\s]+/)![0];
    return "fake-provider-id";
  });
  expect(actionUrl).not.toBe("");
  const token = new URL(actionUrl).pathname.split("/")[2]!;
  expect(JSON.stringify(await fixture.db`SELECT * FROM email_messages WHERE invitation_id=${id}`)).not.toContain(token);
  expect((await fixture.request(`${path}/${id}`, admin.client)).data.invitation.emailState).toBe("accepted");
  expect((await fixture.request(`/api/invitations/${token}`)).data).toEqual({ available: true });
  const denied = await fixture.request(`/api/invitations/${token}`, outsider.client);
  expect(denied.status).toBe(403);
  expect(JSON.stringify(denied.data)).not.toContain("email-invite-team");
  expect((await fixture.request(`/api/invitations/${token}/accept`, outsider.client, {})).status).toBe(403);
  expect((await fixture.request(`/api/invitations/${token}/accept`, invited.client, {})).status).toBe(200);
  expect((await fixture.db`SELECT role FROM organization_memberships WHERE organization_id=${org} AND user_id=${invited.userId}`)[0].role).toBe("member");
  expect((await fixture.request(`/api/invitations/${token}/accept`, invited.client, {})).status).toBe(404);
});

test("revoking an emailed invitation cancels queued delivery and never contacts the provider", async () => {
  const admin = await fixture.signup("email-revoke-admin");
  const org = await fixture.organization(admin.client, "email-revoke-team");
  const path = `/api/organizations/${org}/invitations`;
  const created = await fixture.request(path, admin.client, { role: "admin", recipientEmail: "recipient@example.test" });
  expect(created.status).toBe(201);
  const id = created.data.invitation.id;
  expect((await fixture.request(`${path}/${id}/revoke`, admin.client, {})).status).toBe(200);
  expect((await fixture.db`SELECT state,encrypted_payload FROM email_messages WHERE invitation_id=${id}`)[0]).toMatchObject({ state: "cancelled", encrypted_payload: null });
  let sends = 0;
  await runEmailWorkerOnce(fixture.db, config, async () => { sends++; return "unexpected"; });
  expect(sends).toBe(0);
});

test("invalid recipients and missing send configuration do not create invitations or block copied links", async () => {
  const admin = await unconfigured.signup("email-validation-admin");
  const org = await unconfigured.organization(admin.client, "email-validation-team");
  const path = `/api/organizations/${org}/invitations`;
  const invalid = await unconfigured.request(path, admin.client, { role: "member", recipientEmail: "not-an-email" });
  expect(invalid.status).toBe(422);
  expect(invalid.data.fields.recipientEmail).toBeDefined();
  expect((await unconfigured.db`SELECT id FROM invitations WHERE organization_id=${org}`).length).toBe(0);

    expect((await unconfigured.request(path, admin.client, { role: "member", recipientEmail: "recipient@example.test" })).status).toBe(422);
    expect((await unconfigured.db`SELECT id FROM invitations WHERE organization_id=${org}`).length).toBe(0);
    const copied = await unconfigured.request(path, admin.client, { role: "member" });
    expect(copied.status).toBe(201);
    expect(copied.data.url).toContain("/invitations/");
    expect(copied.data.invitation.recipientEmail).toBeNull();

});
