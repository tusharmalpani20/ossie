import { chromium } from "../../apps/portal/node_modules/playwright-core/index.mjs";
import { pathToFileURL } from "node:url";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
try {
  const page = await browser.newPage();
  for (const file of ["product-launch", "feature-walkthrough"]) {
    await page.goto(pathToFileURL(file + "-audio.mp4").href);
    const video = page.locator("video");
    await video.evaluate(async (v) => {
      v.muted = false;
      v.volume = 0.2;
      v.playbackRate = 2;
      await v.play();
    });
    await page.waitForFunction(
      () => document.querySelector("video").currentTime > 0.5,
    );
    await video.evaluate((v) => (v.currentTime = v.duration - 1.5));
    await page.waitForFunction(() => document.querySelector("video").ended);
    console.log(
      file,
      await video.evaluate((v) => ({
        ended: v.ended,
        audioBytes: v.webkitAudioDecodedByteCount,
        duration: v.duration,
        error: v.error?.code,
      })),
    );
  }
} finally {
  await browser.close();
}
