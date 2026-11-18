import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { appearancePresetIds } from "@ossie/shared";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { createMountedMcpFixture } from "./mounted-test-fixture";

const connectionsPath = "/account/agent-connections";
const apiPath = "/api/account/agent-connections";
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });

async function verifyWidth(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.evaluate(async () => {
    const animations = document.getAnimations().filter(item => item.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.allSettled(animations.map(animation => animation.finished));
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const surface = page.getByRole("dialog");
  if (!await surface.count()) return;
  const bounds = await surface.boundingBox();
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= viewport.width + 1 &&
    bounds.y + bounds.height <= viewport.height + 1).toBe(true);
}

test("live Agent Connections retains workspace styling and permissions at six saved themes and narrow widths", async () => {
  const fixture = await createMountedMcpFixture();
  const evidence = await mkdtemp(join(tmpdir(), "ossie-agent-connections-evidence-"));
  const profile = await mkdtemp(join(tmpdir(), "ossie-agent-connections-profile-"));
  console.info("Agent Connections visual evidence:", evidence);
  let browser: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  try {
    const { native, origin } = fixture;
    const owner = await native.signup("mcp-theme-owner");
    const organization = await native.organization(owner.client, "mcp-theme-org");
    const projectOwner = await native.signup("mcp-theme-project-owner");
    await native.db`INSERT INTO organization_memberships(organization_id,user_id,role)
      VALUES (${organization},${projectOwner.userId},'admin')`;
    const { status } = await native.request(`/api/organizations/${organization}/projects`, projectOwner.client,
      { name: "Onboarding Project", slug: "onboarding" });
    expect(status).toBe(201);
    await native.db`WITH added AS (
      INSERT INTO projects(organization_id,owner_id,name,slug)
      SELECT ${organization}::ulid,${projectOwner.userId}::ulid,'Z Project ' || n,'sample-' || n
      FROM generate_series(1,100) n RETURNING id,organization_id,owner_id
    ) INSERT INTO project_memberships(project_id,organization_id,user_id,role)
      SELECT id,organization_id,owner_id,'owner' FROM added`;
    await fixture.start();

    browser = await chromium.launchPersistentContext(profile, {
      executablePath: Bun.env.PDF_CHROMIUM_EXECUTABLE || "/usr/bin/chromium", chromiumSandbox: true,
      viewport: { width: 1280, height: 800 },
    });
    const page = browser.pages()[0] ?? await browser.newPage();
    page.setDefaultTimeout(7000);
    await page.goto(origin + connectionsPath);
    await page.getByLabel("Email address").fill("mcp-theme-owner@example.test");
    await page.getByLabel("Password", { exact: true }).fill("test-password-123");
    await button(page, "Sign in").click();
    await heading(page, "No agent connections yet").waitFor();

    await button(page, "Choose Organization: no selection").click();
    await page.getByRole("menuitem", { name: /mcp-theme-org/ }).click();
    await button(page, "Choose Organization: mcp-theme-org").waitFor();
    const menu = button(page, "Open account menu for mcp-theme-owner");
    await menu.focus();
    await page.keyboard.press("Enter");
    const entry = page.getByRole("menuitem", { name: "Agent Connections" });
    await entry.focus();
    await page.keyboard.press("Enter");
    await heading(page, "No agent connections yet").waitFor();

    await page.setViewportSize({ width: 320, height: 844 });
    await verifyWidth(page);
    await page.screenshot({ path: join(evidence, "empty-320.png"), fullPage: true });
    const create = button(page, "Create connection");
    await create.focus();
    await page.keyboard.press("Enter");
    let form = dialog(page, "Create connection");
    await form.getByRole("button", { name: "Review access", exact: true }).click();
    await form.getByText("Enter a name.", { exact: true }).waitFor();
    expect(await form.getByLabel("Connection name").evaluate(element => element === document.activeElement)).toBe(true);
    await verifyWidth(page);
    await page.screenshot({ path: join(evidence, "invalid-320.png") });
    await form.getByLabel("Connection name").fill("Customer onboarding assistant");
    await form.getByRole("combobox", { name: "Agent", exact: true }).click();
    await page.getByRole("option", { name: "Codex", exact: true }).click();
    await form.getByRole("button", { name: "Review access", exact: true }).click();
    expect(await form.getByRole("radio", { name: /All projects/ }).getAttribute("aria-checked")).toBe("true");
    await form.getByRole("radio", { name: /Selected projects/ }).click();
    const projectPageTwo = (url: URL) => url.pathname === `/api/organizations/${organization}/projects` && url.searchParams.get("page") === "2";
    const pageRequested = Promise.withResolvers<void>();
    const releasePage = Promise.withResolvers<void>();
    await page.route(projectPageTwo, async route => {
      pageRequested.resolve();
      await releasePage.promise;
      try { await route.continue(); } catch { /* The old directory request was cancelled. */ }
    }, { times: 1 });
    try {
      const requestCancelled = page.waitForEvent("requestfailed", { predicate: request => projectPageTwo(new URL(request.url())) });
      await form.getByRole("button", { name: "Load more Projects", exact: true }).click();
      await pageRequested.promise;
      await form.getByRole("radio", { name: /All projects/ }).click();
      await form.getByRole("radio", { name: /Selected projects/ }).click();
      await form.getByRole("checkbox", { name: /Onboarding Project/ }).waitFor();
      releasePage.resolve();
      await requestCancelled;
      expect(await form.getByRole("button", { name: "Load more Projects", exact: true }).isEnabled()).toBe(true);
    } finally { releasePage.resolve(); }
    await form.getByRole("checkbox", { name: /Onboarding Project/ }).check();
    await form.getByText("Choose tools (22 of 24)", { exact: true }).click();
    expect(await form.getByRole("checkbox", { name: /^Upload screenshot/i }).isChecked()).toBe(true);
    await form.getByRole("checkbox", { name: /Create public link/i }).uncheck();
    await form.getByText("Choose tools (21 of 24)", { exact: true }).waitFor();
    await form.getByText("Data access (14 of 16)", { exact: true }).click();
    expect(await form.getByRole("checkbox", { name: "Screenshot uploads", exact: true }).isChecked()).toBe(true);

    // The mutation commits while the browser loses the reply. Check uses the
    // original operation identifier and reveals the intentional single result.
    let creations = 0;
    const releaseCreateReply = Promise.withResolvers<void>();
    const loseCreate = async (route: import("playwright-core").Route) => {
      if (route.request().method() !== "POST") return route.continue();
      const result = await route.fetch();
      expect(result.ok()).toBe(true);
      creations++;
      await releaseCreateReply.promise;
      try { await route.abort("failed"); } catch { /* The browser deadline already elapsed. */ }
    };
    await page.route("**" + apiPath, loseCreate);
    try {
      await form.getByRole("button", { name: "Create connection", exact: true }).click();
      await form.getByRole("button", { name: "Check status", exact: true }).click({ timeout: 22_000 });
    } finally {
      releaseCreateReply.resolve();
      await page.unroute("**" + apiPath, loseCreate);
    }
    await heading(page, "Customer onboarding assistant").waitFor();
    expect(creations).toBe(1);
    const detail = new URL(page.url()).pathname + new URL(page.url()).search;
    const setup = page.getByText("Setup details", { exact: true });
    const connectionUrl = page.getByLabel("Connection URL");
    const configuration = page.getByLabel("Client configuration");
    expect(await configuration.isVisible()).toBe(true);
    expect(await connectionUrl.isVisible()).toBe(false);
    expect(await button(page, "Copy setup commands").isVisible()).toBe(true);
    await setup.click();
    const endpoint = await connectionUrl.textContent() ?? "";
    expect(endpoint.startsWith(origin + "/mcp/connections/")).toBe(true);
    const commands = await configuration.textContent() ?? "";
    expect(commands).toBe(`codex mcp add ossie-${endpoint.split("/").at(-1)?.toLowerCase()} --url "${endpoint}"`);
    expect(await button(page, "Copy setup commands").count()).toBe(1);
    await browser.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    await button(page, "Copy setup commands").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(commands);
    await button(page, "Copy URL").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(endpoint);
    await verifyWidth(page);
    await setup.click();
    const extraPolicy = JSON.stringify(defaultConnectionPolicy(organization));
    await native.db`INSERT INTO mcp_connections(owner_id, organization_id, name, agent_label, policy)
      SELECT ${owner.userId}::ulid, ${organization}::ulid, 'Example ' || n, 'Other', ${extraPolicy}::text::jsonb
      FROM generate_series(1, 26) n`;
    await native.db`INSERT INTO mcp_connections(owner_id, organization_id, name, agent_label, policy, revoked_at)
      VALUES (${owner.userId}, ${organization}, 'Revoked sample', 'Cursor', ${extraPolicy}::text::jsonb, clock_timestamp())`;
    await page.setViewportSize({ width: 1280, height: 844 });
    await button(page, "Back to Agent Connections").click();
    await page.getByText("Showing 1–25 of 28", { exact: true }).waitFor();
    const pages = page.getByRole("navigation", { name: "Connection pages" });
    await pages.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByText("Showing 26–28 of 28", { exact: true }).waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Agent Connections");
    await page.getByRole("combobox", { name: "Per page", exact: true }).click();
    await page.getByRole("option", { name: "50", exact: true }).click();
    await page.getByText("Showing 1–28 of 28", { exact: true }).waitFor();
    await page.getByRole("combobox", { name: "Sort", exact: true }).click();
    await page.getByRole("option", { name: "Name", exact: true }).click();
    await page.waitForFunction(() => document.querySelector(".agent-collection-list li button")?.textContent?.trim() === "Customer onboarding assistant");
    await page.getByRole("combobox", { name: "Status", exact: true }).click();
    await page.getByRole("option", { name: "Revoked", exact: true }).click();
    await page.getByText("Showing 1–1 of 1", { exact: true }).waitFor();
    expect(await button(page, "Revoked sample").count()).toBe(1);
    await button(page, "Clear filters").click();
    await page.getByRole("combobox", { name: "Organization", exact: true }).click();
    await page.getByRole("option", { name: "mcp-theme-org", exact: true }).click();
    await page.getByText("Showing 1–25 of 28", { exact: true }).waitFor();
    await page.getByRole("combobox", { name: "Agent", exact: true }).click();
    await page.getByRole("option", { name: "Codex", exact: true }).click();
    await page.getByText("Showing 1–1 of 1", { exact: true }).waitFor();
    const search = page.getByRole("searchbox", { name: "Search connections" });
    await search.fill("Absent example");
    await search.press("Enter");
    await heading(page, "No matching connections").waitFor();
    await search.fill("Customer onboarding");
    await search.press("Enter");
    await button(page, "Customer onboarding assistant").focus();
    await page.keyboard.press("Enter");
    await heading(page, "Customer onboarding assistant").waitFor();
    await page.setViewportSize({ width: 320, height: 844 });
    const colors = new Set<string>();
    const detailApi = "**" + apiPath + "/" + new URL(endpoint).pathname.split("/").at(-1);
    const resume = Promise.withResolvers<void>();
    await page.route(detailApi, async route => {
      await resume.promise;
      await route.fulfill({ status: 503, json: { error: "Agent Connections are temporarily unavailable." } });
    }, { times: 1 });
    try {
      await page.goto(origin + detail);
      await page.getByText("Loading connection…", { exact: true }).waitFor();
      await page.screenshot({ path: join(evidence, "loading-320.png"), fullPage: true });
    } finally { resume.resolve(); }
    await page.getByRole("alert").getByText("Agent Connections are temporarily unavailable.", { exact: true }).waitFor();
    await page.screenshot({ path: join(evidence, "service-error-320.png"), fullPage: true });
    await button(page, "Retry").click();
    await heading(page, "Customer onboarding assistant").waitFor();

    for (const theme of appearancePresetIds) {
      await native.db`UPDATE organizations SET internal_theme=${theme},internal_font_pair=${theme} WHERE id=${organization}`;
      await page.goto(origin + connectionsPath);
      await heading(page, "Agent Connections").waitFor();
      await page.getByText("Showing 1–25 of 28", { exact: true }).waitFor();
      expect(await page.locator("html").getAttribute("data-ossie-theme")).toBe(theme);
      for (const width of [1280, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await verifyWidth(page);
        await page.screenshot({ path: join(evidence, `${theme}-connections-${width}.png`) });
      }
      await page.goto(origin + detail);
      await heading(page, "Customer onboarding assistant").waitFor();
      expect(await page.locator("html").getAttribute("data-ossie-theme")).toBe(theme);
      colors.add(await page.getByRole("region", { name: "Connection", exact: true }).evaluate(element => getComputedStyle(element).backgroundColor));
      for (const width of [1280, 390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await setup.click();
        expect(await connectionUrl.isVisible()).toBe(true);
        await verifyWidth(page);
        await page.screenshot({ path: join(evidence, `${theme}-details-${width}.png`), fullPage: true });
        await setup.click();
        await button(page, "Edit permissions").click();
        form = dialog(page, "Edit permissions");
        await form.getByRole("radio", { name: /Selected projects/ }).waitFor();
        expect(await form.getByRole("radio", { name: /Selected projects/ }).getAttribute("aria-checked")).toBe("true");
        await verifyWidth(page);
        if (width === 320) await page.screenshot({ path: join(evidence, `${theme}-permissions-${width}.png`) });
        await page.keyboard.press("Escape");
        await form.waitFor({ state: "hidden" });
        await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Edit permissions");
        expect(await button(page, "Edit permissions").evaluate(element => element === document.activeElement)).toBe(true);
      }
    }
    expect(colors.size).toBeGreaterThan(1);

    await page.getByText("Personal access tokens", { exact: true }).click();
    await button(page, "Create personal token").click();
    form = dialog(page, "Create personal token");
    await form.getByLabel("Token name").fill("Browser token");
    await verifyWidth(page);
    await page.screenshot({ path: join(evidence, "token-form-320.png") });
    await form.getByRole("button", { name: "Create token", exact: true }).click();
    const reveal = dialog(page, "Copy your personal token");
    const secret = await reveal.getByLabel("Personal access token").inputValue();
    expect(/^[A-Za-z0-9_-]{43}$/.test(secret)).toBe(true);
    expect((await fetch(endpoint, { method: "POST", headers: {
      Authorization: "Bearer " + secret, "Content-Type": "application/json", Accept: "application/json, text/event-stream",
    }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).status).toBe(200);
    await reveal.getByRole("button", { name: "Done", exact: true }).click();
    expect(await page.getByLabel("Personal access token").count()).toBe(0);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("chrome://settings/appearance");
    await page.getByRole("combobox", { name: "Page zoom", exact: true }).selectOption("2");
    const debug = await browser.newCDPSession(page);
    for (const theme of appearancePresetIds) {
      await native.db`UPDATE organizations SET internal_theme=${theme},internal_font_pair=${theme} WHERE id=${organization}`;
      await page.goto(origin + detail);
      await heading(page, "Customer onboarding assistant").waitFor();
      expect(await page.locator("html").getAttribute("data-ossie-theme")).toBe(theme);
      expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([640, 2]);
      await button(page, "Edit permissions").click();
      await dialog(page, "Edit permissions").waitFor();
      await verifyWidth(page);
      const save = await button(page, "Save permissions").boundingBox();
      expect(save && save.y + save.height <= 401 && save.x + save.width <= 641).toBe(true);
      const frame = await debug.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      await Bun.write(join(evidence, `${theme}-permissions-zoom200.png`), Buffer.from(frame.data, "base64"));
    }
    await debug.detach();
    await page.goto("chrome://settings/appearance");
    await page.getByRole("combobox", { name: "Page zoom", exact: true }).selectOption("1");
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto(origin + detail);
    await button(page, "Rename").click();
    const rename = dialog(page, "Rename connection");
    const saveName = rename.getByRole("button", { name: "Save name", exact: true });
    expect(await saveName.isEnabled()).toBe(false);
    await rename.getByLabel("Connection name").fill("Renamed onboarding assistant");
    await saveName.press("Enter");
    await heading(page, "Renamed onboarding assistant").waitFor();

    const connectionId = new URL(endpoint).pathname.split("/").at(-1)!;
    const connectionApi = origin + apiPath + "/" + connectionId;
    const portalHeaders = { Cookie: owner.client.cookie, Origin: origin, "Content-Type": "application/json" };
    const approvalDetail = await (await fetch(connectionApi, { headers: portalHeaders })).json();
    const second = await fetch(connectionApi + "/tokens", {
      method: "POST", headers: portalHeaders,
      body: JSON.stringify({ operationId: crypto.randomUUID(),
        proposal: { action: "issue", label: "Second browser token", policyVersion: approvalDetail.policyVersion } }),
    });
    expect(second.status).toBe(200);
    const secondSecret = (await second.json()).secret as string;
    const bearers = [secret, secondSecret];
    const mcp = async (bearer: string, method: "tools/list" | "tools/call", params?: object) => {
      const response = await fetch(endpoint, { method: "POST", headers: {
        Authorization: "Bearer " + bearer, "Content-Type": "application/json", Accept: "application/json, text/event-stream",
      }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      expect(response.status).toBe(200);
      const body = await response.text();
      return JSON.parse(body.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? body);
    };
    const projectId = approvalDetail.policy.projects.projectIds[0] as string;
    const analytics = (bearer: string) => mcp(bearer, "tools/call", {
      name: "get_analytics", arguments: { target: { kind: "project", project_id: projectId } },
    });
    async function verifyAccess(expanded: boolean) {
      for (const bearer of bearers) {
        const { result: { tools } } = await mcp(bearer, "tools/list");
        expect(tools.some((tool: { name: string }) => tool.name === "create_link")).toBe(expanded);
        const { result: { structuredContent } } = await mcp(bearer, "tools/call", { name: "list_projects", arguments: {} });
        expect(structuredContent.projects.map((project: { name: string }) => project.name).sort())
          .toEqual(expanded ? ["Onboarding Project", "Z Project 1"] : ["Onboarding Project"]);
        const report = await analytics(bearer);
        if (expanded) expect(report.result?.structuredContent).toBeUndefined();
        else expect(report.result.structuredContent).toMatchObject({ projectId });
      }
    }
    await button(page, "Edit permissions").click();
    form = dialog(page, "Edit permissions");
    const projectCheckbox = form.locator("label").filter({ has: page.getByText("Z Project 1", { exact: true }) })
      .getByRole("checkbox");
    await projectCheckbox.check();
    await form.getByText("Choose tools (21 of 24)", { exact: true }).click();
    await form.getByRole("checkbox", { name: /Create public link/i }).check();
    await form.getByText("Choose tools (22 of 24)", { exact: true }).click();
    await form.getByText("Data access (14 of 16)", { exact: true }).click();
    await form.getByRole("checkbox", { name: "Analytics", exact: true }).uncheck();
    await form.getByText("Data access (13 of 16)", { exact: true }).click();
    await verifyAccess(false);
    const savePermissions = form.getByRole("button", { name: "Save permissions", exact: true });
    const permissionNote = "Saving updates all active MCP logins and tokens.";
    const permissionNotice = form.locator(".agent-access-notes").getByText(permissionNote, { exact: true });
    async function verifyPermissionNote() {
      await verifyWidth(page);
      await permissionNotice.scrollIntoViewIfNeeded();
      expect(await savePermissions.getAttribute("aria-describedby")).toBe(await permissionNotice.getAttribute("id"));
      expect(await permissionNotice.isVisible()).toBe(true);
    }
    expect(await form.getByText("Approve access for existing credentials", { exact: true }).count()).toBe(0);
    await verifyPermissionNote();
    await page.screenshot({ path: join(evidence, "permissions-save-320.png") });
    await page.setViewportSize({ width: 1280, height: 844 });
    await verifyPermissionNote();
    await page.screenshot({ path: join(evidence, "permissions-save-desktop.png") });
    await savePermissions.press("Enter");
    await form.waitFor({ state: "hidden" });
    await page.getByText("2 selected Projects · 22 tools", { exact: true }).waitFor();
    await verifyAccess(true);

    await button(page, "Edit permissions").click();
    form = dialog(page, "Edit permissions");
    await projectCheckbox.uncheck();
    await form.getByText("Choose tools (22 of 24)", { exact: true }).click();
    await form.getByRole("checkbox", { name: /Create public link/i }).uncheck();
    await form.getByText("Data access (13 of 16)", { exact: true }).click();
    await form.getByRole("checkbox", { name: "Analytics", exact: true }).check();
    await form.getByRole("button", { name: "Save permissions", exact: true }).press("Enter");
    await page.getByText("1 selected Project · 21 tools", { exact: true }).waitFor();
    await verifyAccess(false);
    await page.setViewportSize({ width: 320, height: 844 });

    await button(page, "Edit permissions").click();
    form = dialog(page, "Edit permissions");
    await native.db`UPDATE mcp_connections SET name='Renamed in another tab',revision=revision+1 WHERE id=${connectionId}`;
    await form.getByRole("button", { name: "Save permissions", exact: true }).press("Enter");
    await form.getByRole("button", { name: "Close and reload permissions", exact: true }).click();
    await form.waitFor({ state: "hidden" });
    await heading(page, "Renamed in another tab").waitFor();

    // Current organization loss keeps ownership and the ability to revoke.
    const removal = await native.request(`/api/organizations/${organization}/members/${owner.userId}/remove`, projectOwner.client, {});
    expect(removal.status).toBe(200);
    await page.goto(origin + detail);
    await page.getByText(/Organization access is unavailable/).waitFor();
    expect(await page.getByLabel("Connection URL").count()).toBe(0);
    expect(await button(page, "Edit permissions").count()).toBe(0);
    await verifyWidth(page);
    await page.screenshot({ path: join(evidence, "permission-320.png"), fullPage: true });
    await button(page, "Revoke connection").click();
    await dialog(page, "Revoke connection?").getByRole("button", { name: "Revoke", exact: true }).click();
    await page.getByText(/This connection is revoked/).waitFor();
    expect((await fetch(endpoint, { headers: { Authorization: "Bearer " + secret } })).status).toBe(401);
  } finally {
    try { await browser?.close(); }
    finally {
      try { await fixture.close(); }
      finally { await rm(profile, { recursive: true, force: true }); }
    }
  }
}, 120_000);
