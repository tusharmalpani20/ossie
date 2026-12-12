import { chromium } from "../apps/portal/node_modules/playwright-core/index.mjs";
import fs from "node:fs";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--disable-dev-shm-usage"],
});
const p = await browser.newPage({
  viewport: { width: 1360, height: 800 },
  deviceScaleFactor: 2,
});
p.setDefaultTimeout(9500);
const wait = (ms = 420) => p.waitForTimeout(ms),
  b = (name) => p.getByRole("button", { name, exact: true }),
  t = (text) => p.getByText(text, { exact: true }).last(),
  f = (name) => p.getByLabel(name, { exact: true }),
  shot = async (name, delay = 450) => {
    await wait(delay);
    await p.screenshot({ path: "takes/" + name + ".png" });
  },
  click = async (l) => {
    if (typeof l == "string") l = t(l);
    await l.click();
  },
  fill = (i, v) => p.locator("input:visible,textarea:visible").nth(i).fill(v);
async function type(field, value, key) {
  await field.focus();
  for (let i = 0; i < value.length; i += 2) {
    await field.pressSequentially(value.slice(i, i + 2));
    await shot(key + i, 30);
  }
}
async function tip(name, key) {
  await b(name).hover();
  await shot(key, 800);
}
await p.goto("http://127.0.0.1:4178");
const pw = crypto.randomUUID() + "!Aa1";
await fill(0, "River Studio");
await fill(1, "studio" + Date.now() + "@example.test");
await fill(2, pw);
await fill(3, pw);
await click("Create account");
await p
  .getByRole("textbox", { name: "Organization name" })
  .fill("Summit Trails");
await p
  .getByRole("textbox", { name: "Organization URL slug" })
  .fill("summit-" + Date.now());
await click("Create Organization");
await click(b("New Project"));
await f("Project name").fill("Guest onboarding");
await f("Description (optional)").fill(
  "Interactive guides for first-time hikers.",
);
await click(b("Create Project"));
await shot("home");
await tip("New Demo", "homeTip");
await click(b("New Demo"));
await wait();
await shot("new");
await type(f("Title"), "Book a hike at Cedar Ridge", "name");
await tip("Create Demo", "title26");
await click(b("Create Demo"));
await shot("empty");
const q = await browser.newPage({
  viewport: { width: 1120, height: 630 },
  deviceScaleFactor: 2,
});
await q.goto("file://" + process.cwd() + "/sample.html");
for (let i = 1; i <= 3; i++) {
  await wait();
  await q.screenshot({ path: "takes/hike" + i + ".png" });
  await q.locator("button:visible").first().click();
}
await q.close();
await click(b("Add Screen").last());
await shot("type");
await wait();
await click("Screenshot");
await wait();
await click(b("Upload images"));
await wait();
await p
  .locator("input[type=file]")
  .setInputFiles([3, 2, 1].map((i) => "takes/hike" + i + ".png"));
await wait(1400);
await wait();
await click(b("Done"));
await shot("library");
await click("hike1.png");
await shot("selected");
await click(b("Review selected image"));
await wait();
await f("Screen title (required)").fill("Explore Cedar Ridge");
await f("Screen alt text (required)").fill(
  "Cedar Ridge trail with a Book a hike button",
);
await shot("add");
await click(b("Add Screen"));
await shot("one", 830);
await wait();
await click(b("Close Screen details"));
await shot("first");
await wait();
for (let i of [2, 3]) {
  await click(b("Add screen after screen " + (i - 1)));
  await click("Screenshot");
  await click("hike" + i + ".png");
  await click(b("Review selected image"));
  await wait();
  await f("Screen title (required)").fill(
    i == 2 ? "Pick a departure" : "Reservation confirmed",
  );
  await f("Screen alt text (required)").fill(
    i == 2
      ? "Reserve a morning hike at eight"
      : "Confirmation for the Cedar Ridge hike",
  );
  await click(b("Add Screen"));
  await click(b("Close Screen details"));
  await shot("stage" + i);
}
await click(b("Screen 1: Explore Cedar Ridge"));
await shot("stage1");
await tip("Add Guide", "guideTip");
await click(b("Add Guide"));
await shot("guide");
await wait();
const r = await b("Choose Guide position").boundingBox();
await p.mouse.click(r.x + (r.width * 214) / 1120, r.y + (r.height * 508) / 630);
await shot("place");
await wait();
await type(
  f("Instruction"),
  "Start here to see available departures.",
  "words",
);
await shot("typed");
await click("Next Screen");
await shot("next");
await tip("Add instruction", "addTip");
await click(b("Add instruction"));
await shot("done1", 1200);
await wait();
await click(b("Close Guide"));
await shot("pin");
for (let i of [2, 3]) {
  await click(
    b(
      i == 2 ? "Screen 2: Pick a departure" : "Screen 3: Reservation confirmed",
    ),
  );
  await click(b("Add Guide"));
  await wait(600);
  const r = await b("Choose Guide position").boundingBox();
  await p.mouse.click(
    r.x + (r.width * (i == 2 ? 864 : 214)) / 1120,
    r.y + (r.height * 508) / 630,
  );
  await f("Instruction").fill(
    i == 2
      ? "Choose the morning hike."
      : "You’re booked. See you on the trail!",
  );
  await click(i == 2 ? "Next Screen" : "Finish");
  await shot("next" + i);
  await click(b("Add instruction"));
  await click(b("Close Guide"));
  await shot("pin" + i);
}
await click(b("Screen 1: Explore Cedar Ridge"));
await wait(1000);
await b("Publish").hover();
await shot("publish");
await click(b("Publish"));
await shot("pub");
await wait();
await b("Publish Demo").hover();
await shot("pubtip", 800);
await click(b("Publish Demo"));
await shot("published", 850);
await wait();
await b("Share published copy").hover();
await shot("sharetip", 750);
await click(b("Share published copy"));
await shot("share");
await wait();
await type(f("Link name"), "Guest welcome guide", "link");
await shot("named");
await b("Create Link").hover();
await shot("linktip", 800);
await click(b("Create Link"));
await shot("shared", 950);
await wait();
const open = b("Open Link: Guest welcome guide");
await open.hover();
await shot("open", 800);
const [v] = await Promise.all([p.context().waitForEvent("page"), open.click()]);
await wait(1200);
await v.screenshot({ path: "takes/view1.png" });
const c = await v.context().newCDPSession(v);
let j = 0;
const reels = [];
c.on("Page.screencastFrame", ({ data, sessionId }) => {
  c.send("Page.screencastFrameAck", { sessionId });
  fs.writeFileSync("takes/reel" + j++ + ".png", Buffer.from(data, "base64"));
});
await c.send("Page.startScreencast", { format: "png" });
for (let i = 1; i <= 3; i++) {
  let a = v.getByRole("button", { name: /Follow Guide 1/ });
  let r = await a.boundingBox();
  const begin = j;
  await v.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 36 });
  await wait(450);
  await v.screenshot({ path: "takes/hover" + i + ".png" });
  // Keep a stable loop of the active guide pulse, excluding screen changes.
  for (let attempts = 0; j - begin < 44 && attempts < 50; attempts++)
    await wait(100);
  if (j - begin < 44) throw Error("Insufficient viewer frames");
  reels.push(begin + 2);
  await a.click();
  await wait(1050);
  await v.screenshot({ path: "takes/view" + (i + 1) + ".png" });
}
await c.send("Page.stopScreencast");
await v.getByText("Demo complete", { exact: true }).waitFor();

fs.writeFileSync("takes/reels", reels.join(" "));
await browser.close();
