import { expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { appearancePresetIds } from "@ossie/shared";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { createMountedMcpFixture } from "./mounted-test-fixture";

test("browser OAuth uses existing login and exact consent, and lost global sign-out recovers after fresh login", async () => {
  const fixture = await createMountedMcpFixture();
  const evidence = await mkdtemp(join(tmpdir(), "ossie-mcp-security-evidence-"));
  console.info("MCP Security visual evidence:", evidence);
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    await fixture.start();
    const { origin, native } = fixture;
    const { client } = await native.signup("mcp-browser-owner");
    const org = await native.organization(client, "mcp-browser-space");
    const { data: projectResult, status: projectStatus } = await native.request(`/api/organizations/${org}/projects`, client,
      { name: "Selected Project", slug: "selected-project" });
    expect(projectStatus).toBe(201);

    async function post(path: string, body: object | URLSearchParams, authenticated = true) {
      const isForm = body instanceof URLSearchParams;
      return fetch(origin + path, {
        method: "POST", body: isForm ? body : JSON.stringify(body),
        headers: { origin, "Content-Type": isForm ? "application/x-www-form-urlencoded" : "application/json",
          ...(authenticated ? { Cookie: client.cookie } : {}) },
      });
    }
    const base = defaultConnectionPolicy(org);
    const created = await post("/api/account/agent-connections", {
      operationId: crypto.randomUUID(),
      proposal: { action: "create", name: "Browser Assistant", agentLabel: "Generic OAuth",
        policy: { ...base, projects: { mode: "selected", projectIds: [projectResult.project.id] } } },
    });
    expect(created.ok).toBe(true);
    const connection = (await created.json()).receipt.connectionId;
    const resource = origin + "/mcp/connections/" + connection;
    const callback = origin + "/browser-client-callback";
    const registered = await post("/mcp/oauth/oauth2/register", {
      client_name: "Mounted MCP client", application_type: "native", redirect_uris: [callback],
      token_endpoint_auth_method: "none", response_types: ["code"],
      grant_types: ["authorization_code", "refresh_token"], scope: "mcp offline_access",
    }, false);
    expect(registered.status).toBe(201);
    const { client_id } = await registered.json();

    function authorize() {
      const verifier = randomBytes(32).toString("base64url");
      const state = crypto.randomUUID();
      const params = new URLSearchParams({
        client_id, redirect_uri: callback, response_type: "code", scope: "mcp offline_access",
        resource, code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url"), state,
      });
      return { request: origin + "/mcp/oauth/oauth2/authorize?" + params, verifier, state };
    }
    browser = await chromium.launch({ executablePath: Bun.env.PDF_CHROMIUM_EXECUTABLE || "/usr/bin/chromium", chromiumSandbox: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    async function signIn(target = page, email = "mcp-browser-owner@example.test") {
      await target.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
      await target.getByLabel("Email address").fill(email);
      await target.getByLabel("Password", { exact: true }).fill("test-password-123");
      await target.getByRole("button", { name: "Sign in", exact: true }).click();
    }
    const first = authorize();
    await page.goto(first.request);
    expect(new URL(page.url()).pathname).toBe("/account/agent-connections/sign-in");
    await signIn();
    await page.getByText("Mounted MCP client", { exact: true }).waitFor();
    expect(await page.getByText("Selected Project", { exact: true }).isVisible()).toBe(true);
    expect(await page.getByText("Browser Assistant", { exact: false }).isVisible()).toBe(true);
    expect(await page.getByText(/the assistant can create Links that anyone can use/).isVisible()).toBe(true);
    const actions = page.getByRole("main").locator("footer");
    expect(await actions.getByRole("button").count()).toBe(2);
    for (const name of ["Deny", "Approve"]) {
      const action = actions.getByRole("button", { name, exact: true });
      expect((await action.textContent())?.trim()).toBe("");
      await action.hover();
      await page.locator('[data-slot="tooltip-content"][data-open]').filter({ hasText: name }).waitFor();
    }
    expect((await page.request.get(page.url())).headers()["x-frame-options"]).toBe("DENY");
    const firstConsent = page.url();

    // Each reload uses a freshly authenticated server Session theme response.
    const surfaces = new Set<string>();
    for (const theme of appearancePresetIds) {
      await native.db`UPDATE organizations SET internal_theme=${theme},internal_font_pair=${theme} WHERE id=${org}`;
      for (const width of [1280, 320]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(firstConsent);
        await page.getByText("Mounted MCP client", { exact: true }).waitFor();
        expect(await page.getByRole("main").locator("..").getAttribute("data-ossie-theme")).toBe(theme);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        surfaces.add(await page.getByRole("main").evaluate(element => getComputedStyle(element).backgroundColor));
        await page.getByText("Review tools and data access", { exact: true }).focus();
        await page.keyboard.press("Enter");
        expect(await page.getByRole("list", { name: "Tools", exact: true }).getByText("Create public link", { exact: true }).isVisible()).toBe(true);
        expect(await page.getByRole("list", { name: "Data access", exact: true }).getByText("Published content", { exact: true }).isVisible()).toBe(true);
        await page.screenshot({ path: join(evidence, `${theme}-consent-${width}.png`), fullPage: true });
        await page.keyboard.press("Enter");
      }
    }
    expect(surfaces.size).toBe(appearancePresetIds.length);

    const deny = page.getByRole("button", { name: "Deny", exact: true });
    await deny.focus();
    await Promise.all([page.waitForURL(url => url.pathname === "/browser-client-callback"), page.keyboard.press("Enter")]);
    const denial = new URL(page.url()).searchParams;
    expect(denial.get("state")).toBe(first.state);
    expect(denial.get("error")).toBe("access_denied");
    expect(denial.has("code")).toBe(false);

    await native.signup("mcp-browser-foreign");
    const foreignContext = await browser.newContext();
    try {
      const foreign = await foreignContext.newPage();
      await foreign.goto(authorize().request);
      await signIn(foreign, "mcp-browser-foreign@example.test");
      await foreign.getByText(/This connection is unavailable to your current account/).waitFor();
      expect(await foreign.getByRole("button", { name: "Switch account", exact: true }).isVisible()).toBe(true);
      expect(await foreign.getByText("Selected Project", { exact: true }).count()).toBe(0);
      await foreign.goto(firstConsent);
      await foreign.getByText(/This request is unavailable/).waitFor();
      expect(await foreign.getByRole("button", { name: "Approve", exact: true }).count()).toBe(0);
    } finally {
      await foreignContext.close();
    }

    // The server answers once even if the browser loses the response.
    const lost = authorize();
    await page.goto(lost.request);
    await page.getByRole("button", { name: "Approve", exact: true }).waitFor();
    let submitted = 0;
    const lose = async (route: import("playwright-core").Route) => {
      if (route.request().method() !== "POST") return route.continue();
      const result = await route.fetch();
      submitted++;
      expect(result.status()).toBe(200);
      await route.abort("failed");
    };
    await page.route("**/api/account/agent-connections/consent/*", lose);
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await page.getByRole("button", { name: "Check request", exact: true }).click();
    await page.getByText(/You already answered this request/).waitFor();
    expect(submitted).toBe(1);
    await page.unroute("**/api/account/agent-connections/consent/*", lose);

    const approved = authorize();
    await page.goto(approved.request);
    await Promise.all([page.waitForURL(url => url.pathname === "/browser-client-callback"),
      page.getByRole("button", { name: "Approve", exact: true }).click()]);
    const accepted = new URL(page.url()).searchParams;
    expect(accepted.get("state")).toBe(approved.state);
    const code = accepted.get("code");
    expect(code).toBeTruthy();
    const exchanged = await post("/mcp/oauth/oauth2/token", new URLSearchParams({
      grant_type: "authorization_code", client_id, redirect_uri: callback, resource, code: code!, code_verifier: approved.verifier,
    }), false);
    expect(exchanged.status).toBe(200);
    const { access_token } = await exchanged.json();

    // Expired sign-in history must not make an older active grant unreachable.
    await native.db`INSERT INTO mcp_authorizations
      (connection_id,owner_id,kind,resource,oauth_client_id,oauth_family_id,issued_policy,remaining_policy,issued_policy_version,created_at,expires_at)
      SELECT a.connection_id,a.owner_id,a.kind,a.resource,a.oauth_client_id,'expired-browser-fixture-' || n,
        a.issued_policy,a.remaining_policy,a.issued_policy_version,
        clock_timestamp()-interval '2 days',clock_timestamp()-interval '1 day'
      FROM mcp_authorizations a CROSS JOIN generate_series(1,100) n WHERE a.connection_id=${connection}`;
    await page.goto(origin + "/account/agent-connections?connection=" + connection);
    const older = page.getByRole("button", { name: "Load older sign-ins", exact: true });
    await older.waitFor();
    const revokeGrant = page.getByRole("button", { name: "Revoke OAuth authorization for Mounted MCP client", exact: true });
    expect(await revokeGrant.count()).toBe(0);
    await older.press("Enter");
    await revokeGrant.waitFor();
    expect(await older.count()).toBe(0);
    expect(await page.getByRole("heading", { name: "Agent sign-ins", exact: true })
      .evaluate(element => element === document.activeElement)).toBe(true);

    const signInRow = page.locator("li.agent-management-row").filter({ has: revokeGrant });
    const permissions = signInRow.getByText("Credential permissions", { exact: true });
    const history = signInRow.getByText("Access when first approved", { exact: true });
    const tools = signInRow.getByRole("list", { name: "Tools", exact: true });
    await permissions.click();
    await tools.getByText("List projects", { exact: true }).waitFor();
    expect(await tools.count()).toBe(1);
    expect(await history.count()).toBe(0);
    await signInRow.screenshot({ path: join(evidence, "current-credential-permissions.png") });

    const changed = await post("/api/account/agent-connections", {
      operationId: crypto.randomUUID(),
      proposal: { action: "set-policy", connectionId: connection, revision: 1, applyToAllActive: true,
        policy: { ...base, projects: { mode: "selected", projectIds: [projectResult.project.id] },
          tools: base.tools.filter(tool => tool !== "list_projects") } },
    });
    expect(changed.status).toBe(200);
    await page.reload();
    await older.press("Enter");
    await permissions.click();
    await history.waitFor();
    expect(await tools.getByText("List projects", { exact: true }).count()).toBe(0);
    const originallyListed = history.locator("..").getByText("List projects", { exact: true });
    expect(await originallyListed.isVisible()).toBe(false);
    await signInRow.screenshot({ path: join(evidence, "changed-credential-permissions.png") });
    await history.click();
    expect(await originallyListed.isVisible()).toBe(true);

    await page.goto(origin + "/?tab=profile");
    await page.getByRole("button", { name: "Sign out everywhere", exact: true }).click();
    await page.getByRole("dialog", { name: "Sign out everywhere?", exact: true }).screenshot({ path: join(evidence, "sign-out-confirmation.png") });
    await page.route("**/api/account/sign-out-everywhere", lose);
    await page.getByRole("dialog").getByRole("button", { name: "Sign out everywhere", exact: true }).click();
    await page.getByRole("button", { name: "Check result", exact: true }).click();
    await page.waitForURL(url => url.pathname === "/account/security/sign-out-recovery");
    await signIn();
    await page.getByRole("heading", { name: "Sign-out result", exact: true }).waitFor();
    await page.getByRole("button", { name: "Check result", exact: true }).click();
    await page.getByText(/You were signed out everywhere/).waitFor();
    expect(submitted).toBe(2);
    expect((await fetch(resource, { headers: { Authorization: "Bearer " + access_token } })).status).toBe(401);
    expect((await (await page.request.get(origin + "/api/session")).json()).user.email).toBe("mcp-browser-owner@example.test");
  } finally {
    await browser?.close();
    await fixture.close();
  }
}, 120_000);
