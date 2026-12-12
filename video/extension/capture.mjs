import { chromium } from "../../apps/portal/node_modules/playwright-core/index.mjs";
import fs from "node:fs";
import http from "node:http";
import { execFileSync } from "node:child_process";
import path from "node:path";
const extension = path.resolve("../../apps/extension/dist");
const demo = http.createServer((req, res) => {
  res.setHeader("Content-Type", "text/html");
  res.end(fs.readFileSync("sample.html"));
});
demo.listen(4179, "127.0.0.1");
const browser = await chromium.launchPersistentContext("", {
  executablePath: "/usr/bin/chromium",
  headless: false,
  viewport: null,
  args: [
    "--ozone-platform=wayland",
    "--disable-dev-shm-usage",
    "--disable-extensions-except=" + extension,
    "--load-extension=" + extension,
    "--disable-features=Translate",
  ],
  ignoreDefaultArgs: ["--enable-automation"],
});
let p = browser.pages()[0];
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

const shell = (...args) =>
  execFileSync(args[0], args.slice(1), { encoding: "utf8" });
const key = (...args) => shell("wtype", ...args),
  popup = () => key("-M", "ctrl", "-M", "shift", "-k", "y");
const move = (x, y) => shell("swaymsg", "seat seat0 cursor set " + x + " " + y);
const tap = async (x, y) => {
  move(x, y);
  await wait(85);
  shell("swaymsg", "seat seat0 cursor press button1");
  await wait(70);
  shell("swaymsg", "seat seat0 cursor release button1");
  await wait(300);
};
const screen = async (n, ms = 450) => {
  await wait(ms);
  shell("grim", "takes/" + n + ".png");
};
const summit = await browser.newPage();
await summit.goto("http://127.0.0.1:4179");
await wait();
// Prepare a signed-in extension before the first frame of the films.
popup();
await wait(1200);
await tap(1037, 333);
key("http://127.0.0.1:4178");
await wait(350);
await tap(1037, 361);
await wait(950);
await tap(835, 260);
await wait(1100);
popup();
await wait(1200);

await tap(1012, 301);
await wait(1100);
await browser
  .pages()
  .at(-1)
  .getByRole("button", { name: "Approve extension access" })
  .click();
await wait(1550);
await summit.bringToFront();
popup();
await wait(1200);
await tap(1160, 430);
await tap(985, 613);
await wait(540);
await tap(1150, 495);
await tap(985, 613);
await wait(800);
await tap(1147, 108);
await wait(1050);
await screen("ready");
await tap(1311, 349);
await screen("menu");
await tap(1260, 440);
await screen("demo");
await tap(1150, 349);
await screen("choose");
await tap(1310, 745);
await screen("record", 1300);
for (let [i, x] of [198, 704, 198].entries()) {
  move(x, 654);
  await screen("over" + i, 110);
  await tap(x, 654);
  await screen("logged" + i, 2200);
}
await tap(1282, 392);
await screen("review", 1050);
await tap(1170, 592);
for (let [i, s] of [
  "Start",
  "Start here",
  "Start here to see",
  "Start here to see available",
  "Start here to see available departures.",
].entries()) {
  execFileSync("wl-copy", ["--", s], { stdio: "ignore" });
  await wait(70);
  key("-M", "ctrl", "-k", "a", "-k", "v", "-m", "ctrl");
  await screen("word" + i, 250);
}
await tap(1297, 275);
await screen("second");
for (let [i, s] of [
  "Choose the morning hike.",
  "You’re booked. See you on the trail!",
].entries()) {
  await tap(1170, 592);
  execFileSync("wl-copy", ["--", s], { stdio: "ignore" });
  await wait(80);
  key("-M", "ctrl", "-k", "a", "-k", "v", "-m", "ctrl");
  await screen("edit" + i);
  if (!i) {
    await tap(1297, 275);
    await screen("third");
  }
}
move(1174, 670);
shell("swaymsg", "seat seat0 cursor press button5");
shell("swaymsg", "seat seat0 cursor release button5");
await screen("finalReview", 700);
await tap(1195, 768);
await screen("save");
await tap(1267, 744);
await screen("saved", 1550);
await tap(1170, 429);
await wait(1500);
p = browser.pages().at(-1);
const session = await browser.newCDPSession(p);
await session.send("Emulation.setDeviceMetricsOverride", {
  width: 1360,
  height: 800,
  deviceScaleFactor: 2,
  mobile: false,
});
await shot("draft");
await click(b("Demo details"));
await wait();
await shot("details");
for (let [i, s] of [
  "Book",
  "Book a hike",
  "Book a hike at Cedar Ridge",
].entries()) {
  await f("Title").fill(s);
  await shot("title" + i, 190);
}
await wait(1200);
await click(b("Close Demo details"));
await shot("generated", 950);
await b("Publish").hover();
await shot("publish", 750);
await click(b("Publish"));
await b("Publish Demo").waitFor();
await shot("pub", 850);
await click(b("Publish Demo"));
await b("Share published copy").waitFor();
await shot("published", 850);
await click(b("Share published copy"));
await shot("share", 700);
await type(f("Link name"), "Guest welcome guide", "link");
await shot("named");
await click(b("Create Link"));
await b("Open Link: Guest welcome guide").waitFor();
await shot("shared", 950);
const open = b("Open Link: Guest welcome guide");
await open.hover();
await shot("open", 700);
const [v] = await Promise.all([browser.waitForEvent("page"), open.click()]);
const vc = await browser.newCDPSession(v);
await vc.send("Emulation.setDeviceMetricsOverride", {
  width: 1360,
  height: 800,
  deviceScaleFactor: 2,
  mobile: false,
});
await wait(1100);
await v.screenshot({ path: "takes/view1.png" });
const c = await browser.newCDPSession(v);
let j = 0;
const reels = [];
c.on("Page.screencastFrame", ({ data, sessionId }) => {
  c.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  fs.writeFileSync("takes/reel" + j++ + ".png", Buffer.from(data, "base64"));
});
await c.send("Page.startScreencast", {
  format: "png",
  maxWidth: 1360,
  maxHeight: 800,
});
for (let i = 1; i <= 3; i++) {
  const a = v.getByRole("button", { name: /Follow Guide 1/ });
  console.log(await a.boundingBox());
  let start = j;
  await a.hover();
  for (let z = 0; z < 55 && j < start + 44; z++) await wait(100);
  reels.push(start + 2);
  console.log(j);
  await a.click();
  await wait(1080);
  await v.screenshot({ path: "takes/view" + (i + 1) + ".png" });
}
await c.send("Page.stopScreencast");
fs.writeFileSync("takes/reels", reels.join(" "));
await v.getByText("Demo complete", { exact: true }).waitFor();

c.removeAllListeners("Page.screencastFrame");
await wait(300);
await browser.close();
demo.close();
