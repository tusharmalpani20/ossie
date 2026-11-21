import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1";
const mounted = enabled ? test : test.skip;
const session = `ossie-media-redaction-${crypto.randomUUID().slice(0, 8)}`;
const id = (last: number) => String(last).padStart(26, "0");
const projectId = id(1);
const assetId = id(2);
const copyId = id(3);
const assetPath = `/api/projects/${projectId}/media/${assetId}`;
const asset = {
  id: assetId, projectId, filename: "listing.png", title: "Listing screenshot", altText: "Test listing",
  mimeType: "image/png", width: 800, height: 500, byteSize: 12000, sourceType: "capture",
  creator: { id: id(4), name: "Author" }, createdAt: "2026-11-21T06:00:00.000Z", revision: 1, usageCount: 1,
};
const requests: { method: string; path: string; body: unknown }[] = [];
let root: string, evidence: string, server: ReturnType<typeof Bun.serve>;
let loseAcknowledgement = false;
async function browser(...args: string[]) {
  const child = Bun.spawn(["agent-browser", "--session", session, ...args], { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code) throw Error(err || out);
  return out;
}
async function evaluate(code: string) {
  return JSON.parse(await browser("eval", "-b", Buffer.from(code).toString("base64")));
}
async function click(name: string) {
  return browser("find", "role", "button", "click", "--name", name, "--exact");
}

beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp("/tmp/ossie-media-redaction-fixture-");
  evidence = await mkdtemp("/tmp/ossie-media-redaction-evidence-");
  await symlink(resolve("apps/portal/node_modules"), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import { MediaDetail } from '${resolve("apps/portal/src/MediaDetail.tsx")}';
    import '${resolve("packages/ui/src/styles/globals.css")}';
    createRoot(document.getElementById('root')).render(<MediaDetail projectId="${projectId}" assetId="${assetId}"
      projectRole="member" authorityError="" onClose={()=>{}} onOpenSource={id=>window.openedCopy=id}
      onBusy={()=>{}} onSaved={()=>{}} onUnavailable={()=>{}} checkAuthority={async()=>true} finalFocus={()=>null} />);
  `);
  await Bun.write(`${root}/index.html`, '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({
    configFile: false, root, logLevel: "warn", plugins: [react(), tailwindcss()],
    resolve: { alias: { react: resolve("apps/portal/node_modules/react"), "react-dom": resolve("apps/portal/node_modules/react-dom") } },
    build: { outDir: `${root}/dist` },
  });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === assetPath) return Response.json({ asset, canDelete: false });
    if ([`${assetPath}/thumbnail`, `${assetPath}/original`].includes(pathname)) {
      return new Response('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="#e3d8ff"/><text x="32" y="75" font-size="34">Listing screenshot</text></svg>',
        { headers: { "Content-Type": "image/svg+xml" } });
    }
    if (pathname.startsWith(`${assetPath}/redact/`)) {
      const operationId = pathname.split("/").at(-1);
      const body = request.method === "POST" ? await request.json() : null;
      requests.push({ method: request.method, path: pathname, body });
      if (request.method === "POST" && loseAcknowledgement) return new Response(null, { status: 503 });
      return Response.json({ operationId, asset: { id: copyId, projectId, sourceType: "derivative", sourceAssetId: assetId } });
    }
    const file = Bun.file(`${root}/dist${pathname === "/" ? "/index.html" : pathname}`);
    return await file.exists() ? new Response(file) : new Response(null, { status: 404 });
  } });
}, 60000);

afterAll(async () => {
  if (!enabled) return;
  try { await browser("close"); }
  finally {
    server?.stop(true);
    if (root) await rm(root, { recursive: true, force: true });
  }
  console.info(`Media redaction evidence ${evidence}`);
});

mounted("Media Library redaction marks exact pixels, saves a separate copy and checks the original attempt", async () => {
  for (const width of [1280, 390]) {
    loseAcknowledgement = width === 390;
    const firstRequest = requests.length;
    await browser("set", "viewport", String(width), "844");
    await browser("open", server.url.href);
    await browser("wait", "--fn", "!!document.querySelector('button[aria-label=\"Redact screenshot\"]:enabled')");
    await click("Redact screenshot");
    await browser("wait", "--fn", "!!document.querySelector('button[aria-label=\"Add area\"]:enabled')");
    await click("Add area");
    const layout = await evaluate(`(() => {
      const dialog = document.querySelector('.media-redaction-dialog');
      const footer = Array.from(dialog.querySelectorAll('footer button'));
      const fill = getComputedStyle(dialog.querySelector('.crop-redaction-fill'));
      return { left: footer[0].getBoundingClientRect().left, right: footer[1].getBoundingClientRect().left,
        iconActions: [...footer, dialog.querySelector('button[aria-label="Clear area"]')].every(button =>
          button && !button.textContent.trim() && !!button.querySelector('svg[aria-hidden="true"]') && button.getBoundingClientRect().width >= 44),
        overflows: dialog.scrollWidth > dialog.clientWidth, color: fill.backgroundColor, maskWidth: fill.width };
    })()`);
    expect(layout.left).toBeLessThan(layout.right);
    expect(layout.iconActions).toBe(true);
    expect(layout.overflows).toBe(false);
    expect(layout.color).toBe("rgb(0, 0, 0)");
    expect(layout.maskWidth).not.toBe("0px");
    await browser("wait", "--fn", "Array.from(document.querySelectorAll('button[aria-label=\"Save redacted copy\"]:enabled')).some(button=>getComputedStyle(button).opacity==='1')");
    await browser("screenshot", `${evidence}/select-${width}.png`);
    await click("Save redacted copy");
    if (loseAcknowledgement) {
      await browser("wait", "--text", "Check whether the redacted copy was saved before trying again.");
      expect(await evaluate("document.activeElement.getAttribute('aria-label')")).toBe("Check if saved");
      await browser("press", "Escape");
      expect(await evaluate("!!document.querySelector('.media-redaction-dialog')")).toBe(true);
      await browser("screenshot", `${evidence}/check-${width}.png`);
      await click("Check if saved");
    }
    await browser("wait", "--text", "Redacted copy saved");
    await browser("screenshot", `${evidence}/saved-${width}.png`);
    await click("Open redacted copy");
    expect(await evaluate("window.openedCopy")).toBe(copyId);
    const operations = requests.slice(firstRequest);
    expect(operations[0]).toMatchObject({ method: "POST", body: { region: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } } });
    expect(operations).toHaveLength(loseAcknowledgement ? 2 : 1);
    if (loseAcknowledgement) expect(operations[1]).toEqual({ method: "GET", path: operations[0]?.path, body: null });
  }
}, 45000);
