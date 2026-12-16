import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import { createApi } from "./api";
import { createHttpFixture } from "./http-test-fixture";
import { portalShellHeaders } from "./portal-shell-headers";
import { runFreshSourceProcess } from "./fresh-source-process";

const mounted = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1" ? test : test.skip;

mounted("Project Admin assignment, role review, lost response and scoped roster and settings", async () => {
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_role_ui" });
  const evidence = await mkdtemp("/tmp/ossie-role-ui-");
  const session = `ossie-role-${crypto.randomUUID().slice(0, 8)}`;
  async function browser(...args: string[]) {
    const result = await runFreshSourceProcess({
      command: ["agent-browser", "--session", session, ...args],
      cwd: resolve("."), env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 15_000, maxBytes: 1024 * 1024,
    });
    if (result.exit) throw new Error(args.join(" ") + " " + (result.stderr || result.stdout));
    return result.stdout.trim();
  }
  const wait = (condition: string) => browser("wait", "--fn", condition);
  const click = async (label: string) => {
    const selector = `button[aria-label="${label}"]:enabled`;
    await browser("wait", selector);
    await browser("click", selector);
  };
  async function choose(label: string, role: string) {
    await click(label);
    await browser("wait", '[role="option"]');
    await browser("find", "role", "option", "click", "--name", role, "--exact");
  }
  async function capture(name: string) {
    await wait("document.fonts.status==='loaded' && document.getAnimations().every(a=>a.playState!=='running' || a.effect?.getTiming().iterations===Infinity)");
    expect(await browser("eval", "document.documentElement.scrollWidth <= innerWidth")).toBe("true");
    await browser("screenshot", `${evidence}/${name}.png`);
  }

  await fixture.setup();
  let server: ReturnType<typeof Bun.serve> | undefined;
  try {
    const owner = await fixture.signup("owner");
    const org = await fixture.organization(owner.client, "workspace");
    const actor = await fixture.signup("priya");
    const member = await fixture.signup("alex");
    for (const user of [actor, member]) {
      await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${user.userId},'member')`;
      await fixture.db`UPDATE sessions SET active_organization_id=${org} WHERE user_id=${user.userId}`;
    }
    const project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client, {
      name: "Inventory", slug: "inventory",
    })).data.project;
    const path = `/api/projects/${project.id}/members`;
    expect((await fixture.request(path, owner.client, { userId: member.userId })).status).toBe(200);
    const dist = resolve("apps/portal/dist");
    let loseResponse = false, roleWrites = 0;
    server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
      const { pathname } = new URL(req.url);
      const user = pathname === "/__owner" ? owner : pathname === "/__admin" ? actor : null;
      if (user) return new Response("Fixture", { headers: { "Set-Cookie": `${user.client.cookie}; Path=/; HttpOnly; SameSite=Lax` } });
      if (pathname.startsWith("/api/")) {
        const response = await api(req);
        if (req.method === "POST" && pathname.endsWith("/role")) {
          roleWrites++;
          if (loseResponse && response.ok) return Response.json({ error: "Response lost." }, { status: 503 });
        }
        return response;
      }
      if (pathname.startsWith("/assets/") || pathname.startsWith("/brand/")) return new Response(Bun.file(dist + pathname));
      return new Response(Bun.file(dist + "/index.html"), { headers: portalShellHeaders(pathname) });
    } });
    const api = createApi(fixture.db, server.url.origin);
    const url = server.url.origin + `/projects/${project.id}?view=`;
    const roleTrigger = 'button[aria-label="Project role for priya"]';
    const roleConfirmed = (role: string) => wait(`!document.querySelector('[role=dialog]') && document.querySelector('${roleTrigger}:enabled')?.textContent.includes('${role}')`);
    await browser("set", "viewport", "1280", "800");
    await browser("open", server.url.origin + "/__owner");
    await browser("open", url + "members");
    await click("Add Organization member");
    await browser("wait", ".member-candidate:enabled");
    await browser("click", ".member-candidate");
    await click("Review member");
    await choose("Project role", "Project Admin");
    await capture("add-admin");
    await click("Add priya to Project");
    await roleConfirmed("Admin");
    await capture("owner-desktop");
    await choose("Project role for priya", "Project Member");
    await click("Cancel");
    await roleConfirmed("Admin");
    expect(roleWrites).toBe(0);
    await choose("Project role for priya", "Project Member");
    await click("Confirm role change");
    await roleConfirmed("Member");
    await browser("set", "viewport", "390", "844");
    await capture("owner-mobile");
    await browser("set", "viewport", "320", "720");
    await capture("owner-small");
    await browser("set", "viewport", "390", "844");
    await choose("Project role for priya", "Project Admin");
    await capture("promote-mobile");
    loseResponse = true;
    await click("Confirm role change");
    await click("Check membership status");
    await roleConfirmed("Admin");
    expect(roleWrites).toBe(2);
    await browser("open", server.url.origin + "/__admin");
    await browser("open", url + "members&memberAction=transfer");
    await browser("wait", 'button[aria-label="Remove from Project: alex"]:enabled');
    expect(await browser("eval", `document.querySelectorAll('.member-row [role=combobox], .member-row button, [role=dialog]').length`)).toBe("1");
    await capture("admin-mobile");
    await browser("open", url + "settings");
    await browser("wait", "#project-name");
    expect(await browser("eval", `!document.querySelector('#project-name').readOnly && document.querySelector('#project-slug').readOnly && !document.querySelector('button[aria-label="Transfer ownership"], button[aria-label="Delete Project"]')`)).toBe("true");
    await capture("admin-settings");
  } finally {
    console.log("Project role UI evidence", evidence);
    try { await browser("screenshot", evidence + "/last.png"); }
    finally { await browser("close"); server?.stop(true); await fixture.teardown(); }
  }
}, 120_000);
