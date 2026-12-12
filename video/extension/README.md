# Ossie Capture films

The launch and walkthrough show a three-click hike reservation in the Ossie Capture side panel. Both start with a connected extension. The author reviews the captured screens and changes instructions in the extension. Ossie opens the generated private draft for naming, publication and sharing. The last sequence follows that link as a viewer. Summit is a fictional local booking example. No reservation or external publication is made.

## Render from the supplied captures

From this folder on Linux, install Node.js 24, Bash, g++ with OpenMP, pkg-config, Cairo, FreeType, FFmpeg with libx264 and ffprobe. The archive includes the original captured media, rasterized brand artwork and Plus Jakarta Sans with its license.

On a fresh checkout, restore the recordings with `unzip -n ossie-capture-source.zip 'takes/*'`. The website uses the finished MP4s with audio and their PNG covers directly, so building the site skips this step.

```sh
bash render.sh launch
bash render.sh walk
```

Each command writes a silent MP4, its PNG cover and the **-audio.mp4** delivery file. Run sequentially. Use `bash render.sh walk 6.5 18.5 27 47` for stills at selected seconds in review/. Use `bash verify.sh` to decode both films and make one-second contact sheets.

Edit the two timelines and covers in film.cpp. The crops and cursor positions use 1360 × 800 logical pixels. draw.hpp contains the camera and drawing helpers. main.hpp renders at 60 fps. The original instrumental compositions and synchronized sound cues live in soundtrack.mjs. To remix only, use `node soundtrack.mjs launch` or `node soundtrack.mjs walk` with the silent MP4 present.

## Record a fresh workflow

This step requires the repository. Use a private Linux machine with Bun, Chromium at /usr/bin/chromium, PostgreSQL with pgx_ulid, curl, Sway, Wayland client headers, grim, wtype, wl-copy, librsvg and woff2_decompress. Install the workspace dependencies and build both apps first. Keep a copy of takes/ before refreshing it.

```sh
# Run from video/extension
bun --cwd=../../apps/portal run build
bun --cwd=../../apps/extension run build
bash assets.sh
bash studio.sh
```

studio.sh runs a disposable PostgreSQL cluster with local trust on port 55486, the portal on 4178 and the Summit fixture on 4179. All three listen on loopback. The script creates a separate headless Sway display and temporary Chromium profile. seat.c exposes a virtual pointer to that display. capture.mjs uses Playwright, keyboard input and mouse events to connect the unpacked extension and record actual actions in the side panel. Summit delays its page change briefly so the clicked control remains visible during the extension screenshot. The script stops the services on exit and prints the location of the temporary cluster.

The edit uses 2× captures of the side panel and portal, recorded guide animation from Chromium and a composited pointer. Review the frames before rerendering. Browser chrome, font or layout changes can move the side-panel controls, and slower recording hosts may require longer waits. After rendering, run `node playback.mjs` within the repo for local Chromium playback and seeking checks.
