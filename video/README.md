# Ossie films

Both edits use the local Ossie portal, original Iris brand art and Plus Jakarta Sans. Summit is a fictional booking example built for the Demo. No booking service, customer data, audio or external media is involved.

## Render from saved takes

Run from the video directory on Linux with Bash, g++ with OpenMP, pkg-config, Cairo, FreeType and FFmpeg with libx264. The source archive includes the captured media, font and logo. No app server is needed to render it.

```sh
bash render.sh launch
bash render.sh walk
```

Each command makes the matching MP4 and PNG cover. Use `bash render.sh walk 23.3 29.8` to inspect specific seconds in review/. Use `bash verify.sh` for metadata, frame sheets and a full decode of each film.

Edit copy, camera crops, time in seconds, cursor paths and covers in film.cpp. Drawing and easing live in draw.hpp, frame counts and parallel output in main.hpp. The edit combines 2× Playwright captures, progressive text entry, recorded viewer guide motion and a composited pointer. Crops and click coordinates use 1360 × 800 CSS pixels. Check these after a UI change.

## Refresh the recordings

Within this repository, install dependencies with Bun and build the portal first. Recording needs Node 24, Chromium at /usr/bin/chromium, PostgreSQL tools with pgx_ulid, curl, rsvg-convert and woff2_decompress. Run as a regular user on a private local machine. Keep a copy of takes/ before replacing it.

```sh
bun --cwd=../apps/portal run build
bash assets.sh
bash studio.sh
```

studio.sh starts a temporary loopback PostgreSQL cluster on port 55486 with local trust and an isolated Ossie server on 4178. It stops both on exit and reports the temporary folder. capture.mjs creates a disposable workspace, uses sample.html to make three screenshots, authors a Demo and opens its link locally. The pointer pulse uses short loops indexed by takes/reels. Rerender both cuts after capture. With the app dependencies installed, `node playback.mjs` also checks local Chromium playback and seeking.

## Add original music and sound effects

After rendering the silent films, run these commands in video/ with Node 24 and FFmpeg.

```sh
node soundtrack.mjs launch
node soundtrack.mjs walk
```

These create product-launch-audio.mp4 and feature-walkthrough-audio.mp4 with 48 kHz stereo AAC. The original video streams are copied unchanged. Edit soundtrack.mjs to adjust the score and click timings. Run `bash verify.sh product-launch-audio feature-walkthrough-audio` to check both files.
