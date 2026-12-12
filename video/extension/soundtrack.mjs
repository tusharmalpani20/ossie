// Original stereo score and UI Foley. All cue times refer to film.cpp.
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const walk = process.argv[2] === "walk";
if (!walk && process.argv[2] !== "launch") throw Error("Choose launch or walk");
const file = walk ? "feature-walkthrough" : "product-launch";
const rate = 48000,
  beat = walk ? 0.625 : 0.5,
  bars = walk ? 22 : 18,
  frames = rate * beat * 4 * bars;
const mix = new Float32Array(frames * 2);
const { sin, cos, exp, PI, tanh, min, max } = Math,
  tau = PI * 2;
let seed = 512;
function noise() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
}
function play(start, length, volume, pan, sample) {
  const offset = Math.round(rate * start),
    n = min(frames - offset, Math.round(length * rate));
  const l = volume * cos(((pan + 1) * PI) / 4),
    r = volume * sin(((pan + 1) * PI) / 4);
  for (let j = 0; j < n; j++) {
    const v = sample(j / rate) * min(1, j / 32, (n - j) / 180);
    mix[(offset + j) * 2] += v * l;
    mix[(offset + j) * 2 + 1] += v * r;
  }
}
function key(time, note, duration, gain, pan = 0, bright = false) {
  const w = tau * 440 * 2 ** ((note - 69) / 12);
  play(time, duration + 0.55, gain, pan, (t) => {
    const a = w * t,
      strike = exp(-t * (bright ? 10 : 6));
    const env =
      (1 - exp(-t * (bright ? 680 : 165))) *
      exp(-t * (bright ? 3.8 : 1.35) - max(0, t - duration) * 10);
    return (
      env *
      (0.77 * sin(a + strike * (bright ? 1.15 : 0.53) * sin(2.002 * a)) +
        0.23 * sin(0.997 * a) +
        0.16 * strike * sin(4.01 * a))
    );
  });
}
function bass(t, pitch, dur, gain) {
  const w = tau * 440 * 2 ** ((pitch - 69) / 12);
  play(t, dur + 0.12, gain, 0, (s) => {
    const a = w * s + 0.21 * (1 - exp(-s * 66));
    return (
      (1 - exp(-s * 95)) *
      exp(-s * 1.6 - max(0, s - dur) * 46) *
      tanh(1.25 * sin(a) + 0.36 * sin(2 * a) + 0.17 * sin(3 * a))
    );
  });
}
function kick(t, g) {
  play(
    t,
    0.39,
    g,
    0,
    (x) =>
      sin(tau * 51 * x + 14 * (1 - exp(-40 * x))) * exp(-10 * x) +
      noise() * 0.19 * exp(-220 * x),
  );
}
function brush(t, g, pan, decay) {
  let last = 0,
    low = 0;
  play(t, 6 / decay, g, pan, (x) => {
    const a = noise();
    low += 0.42 * (a - low);
    const v = low - last;
    last = low;
    return v * exp(-decay * x);
  });
}
function snap(t, g) {
  for (let i = 0; i < 3; i++)
    brush(t + i * 0.009, g * (1 - i * 0.22), 0.17 * (i - 1), i === 2 ? 19 : 68);
  play(
    t,
    0.17,
    g * 0.31,
    0,
    (x) => sin(1170 * x + 2 * (1 - exp(-60 * x))) * exp(-33 * x),
  );
}
// Bass roots and close electric-piano voicings in D major.
const chords = [
  [31, 54, 57, 59, 62, 66],
  [38, 54, 57, 61, 64, 69],
  [35, 54, 57, 61, 62, 66],
  [33, 52, 55, 59, 62, 64],
  [30, 52, 57, 61, 64, 69],
  [28, 55, 59, 62, 66, 69],
  [38, 54, 57, 59, 64, 66],
  [33, 52, 57, 61, 64, 71],
];
const changes = walk
  ? [0, 1, 2, 3, 0, 4, 5, 7, 0, 1, 2, 3, 5, 4, 0, 7, 2, 4, 0, 3, 7, 6]
  : [0, 2, 0, 3, 6, 4, 0, 7, 2, 4, 0, 3, 5, 7, 0, 7, 6, 6];
const hooks = [
  [
    [0, 74],
    [0.75, 78],
    [1.5, 81],
    [2.75, 78],
    [3.5, 76],
  ],
  [
    [0.5, 73],
    [1.5, 76],
    [2, 74],
  ],
  [
    [0, 71],
    [1, 74],
    [1.75, 78],
    [3, 81],
  ],
  [
    [0, 83],
    [0.75, 81],
    [2, 76],
    [3.5, 73],
  ],
];
for (let b = 0; b < bars; b++) {
  const start = b * beat * 4,
    [root, ...notes] = chords[changes[b]];
  const last = walk ? b === 21 : b >= 16,
    intro = b < 2,
    quiet = walk ? b === 8 || b === 13 : b === 3 || b === 11;
  if (!walk && b === 17) break;
  const swing = walk ? 0.048 : 0.017;
  const at = (k) => start + k * beat + (k % 1 === 0.5 ? swing : 0);
  const rhythm = last
    ? [0]
    : intro || quiet
      ? [0, 2.5]
      : walk
        ? [0, 1.5, 3.25]
        : [0, 1.5, 2.75, 3.5];
  rhythm.forEach((k, i) => {
    notes.forEach((p, j) =>
      key(
        at(k) + 0.009 * j,
        p,
        last ? 1.35 : i === 0 ? 0.54 : 0.2,
        (i === 0 ? 0.093 : 0.051) * (j === 4 ? 0.68 : 1),
        0.28 * (j - 2),
      ),
    );
  });
  // A slow, stereo pad behind the short chord strikes.
  for (let j of [0, 2, 3]) {
    const w = tau * 440 * 2 ** ((notes[j] - 69) / 12);
    for (let side of [-1, 1])
      play(
        start,
        beat * 4 + 0.7,
        0.032,
        side * 0.78,
        (x) =>
          sin(x * w * (1 + side * 0.002)) *
          (1 - exp(-x * 5)) *
          exp(-max(0, x - beat * 3.5) * 4),
      );
  }
  bass(start, root, last ? 1.22 : 0.72, 0.31);
  if (!last && !quiet && !intro) {
    bass(at(1.5), root + 12, 0.17, 0.18);
    bass(at(2.5), root, 0.36, 0.28);
    if (b % 2 === 0) bass(at(3.5), root + 7, 0.14, 0.16);
  }
  if (last || intro || quiet) {
    kick(start, 0.31);
    continue;
  }
  for (let k of walk ? [0, 2.5] : [0, 1.5, 2, 3.5])
    kick(at(k), walk ? 0.31 : 0.43);
  for (let k of [1, 3]) snap(at(k) + 0.009, walk ? 0.19 : 0.31);
  for (let k = 0; k < 8; k++)
    brush(
      at(k * 0.5) + 0.004 * noise() + 0.005,
      (k % 2 ? 0.15 : 0.064) * (walk ? 0.68 : 1),
      k % 2 ? -0.36 : 0.3,
      k === 7 ? 27 : 56,
    );
  if (!walk) {
    for (let k = 0; k < 4; k++)
      key(
        at(k + 0.5),
        notes[(k + b) % 5] + 12,
        0.13,
        0.067,
        k % 2 ? 0.49 : -0.49,
        true,
      );
  }
}
// Leave breathing room around the editor instructions.
for (let b of walk
  ? [0, 1, 4, 7, 9, 12, 15, 18, 19]
  : [0, 1, 4, 5, 8, 10, 12, 14, 15]) {
  for (let [k, p] of hooks[b % 4])
    key((b * 4 + k) * beat, p, 0.33, walk ? 0.108 : 0.142, -0.13, true);
}
for (let [i, p] of [74, 78, 81, 86].entries()) {
  key(
    (walk ? 52.55 : 32.38) + i * (walk ? 0.19 : 0.26),
    p,
    1.12,
    0.16,
    i * 0.16 - 0.24,
    true,
  );
}
// Crossfeed the music into a short, damped stereo delay before adding dry clicks.
for (const [delay, gain] of [
  [beat * 0.75, 0.18],
  [beat * 1.5, 0.095],
  [0.049, 0.11],
  [0.077, 0.075],
]) {
  const d = 2 * Math.round(delay * rate);
  for (let j = mix.length - 1; j >= d; j--) mix[j] += gain * mix[(j - d) ^ 1];
}
function click(t, g) {
  const pan = noise() * 0.19;
  brush(t, g, pan, 145);
  play(
    t,
    0.07,
    g,
    pan,
    (x) => (sin(6400 * x) + 0.42 * sin(12100 * x)) * exp(-147 * x),
  );
  play(t + 0.019, 0.063, g * 0.74, pan, (x) => sin(3380 * x) * exp(-105 * x));
}
for (let t of walk
  ? [
      2.65, 5.85, 7.23, 8.43, 10.28, 12.5, 14.73, 17.1, 20.99, 23.12, 26.27,
      27.53, 29.03, 30.56, 32.1, 35.53, 37.88, 39.94, 42.83, 44.60, 47.13,
      48.98, 50.88,
    ]
  : [
      3.52, 10.84, 12.21, 13.66, 15.09, 16.46, 17.82, 19.28, 23.13, 25.23,
      27.98, 30.08, 32.11,
    ])
  click(t, 0.25);
for (let [start, len] of walk
  ? [
      [23.25, 1.32],
      [32.55, 0.54],
      [40.3, 1.22],
    ]
  : [[19.97, 0.76]]) {
  for (let t = start; t < start + len; t += 0.12 + 0.045 * noise())
    click(t, 0.059 + 0.018 * noise());
}
for (let t of walk
  ? [3.5, 21.4, 33.9, 45, 52.55]
  : [4.15, 6.85, 10, 13.95, 19.55, 25.65, 32.35]) {
  let a = 0,
    b = 0;
  play(t - 0.42, 0.73, walk ? 0.125 : 0.18, 0.08, (x) => {
    a += (noise() - a) * (0.03 + 0.16 * x);
    b += 0.014 * (a - b);
    return (a - b) * exp(-((x - 0.39) ** 2) / 0.024);
  });
}
if (!walk)
  for (let t of [0.04, 1.05, 2.07])
    play(t, 0.16, 0.19, 0, (x) => sin(1170 * x + 12500 * x * x) * exp(-24 * x));
for (let i = 0; i < mix.length; i++)
  mix[i] =
    tanh(1.65 * mix[i]) * min(1, i / 540, (mix.length - i) / (rate * 1.65));
// Measure before applying a single constant gain to preserve musical dynamics.
const pcm = file + "-" + process.pid + ".tmp";
fs.writeFileSync(pcm, Buffer.from(mix.buffer));
process.on("exit", () => fs.unlinkSync(pcm));
function ffmpeg(args) {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...args], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  if (result.status !== 0) throw Error(result.stderr.toString());
  return result.stderr.toString();
}
const raw = ["-f", "f32le", "-ar", String(rate), "-ac", "2", "-i", pcm];
const stats = ffmpeg([...raw, "-af", "ebur128=peak=true", "-f", "null", "-"])
  .split("Summary:")
  .pop();
const gain = min(
  (walk ? -17 : -15) - Number(stats.match(/I:\s+([-\d.]+)/)[1]),
  -1.8 - Number(stats.match(/Peak:\s+([-\d.]+)/)[1]),
);
ffmpeg([
  "-y",
  "-i",
  file + ".mp4",
  ...raw,
  "-map",
  "0:v:0",
  "-map",
  "1:a:0",
  "-c:v",
  "copy",
  "-af",
  "volume=" + gain + "dB",
  "-c:a",
  "aac",
  "-b:a",
  "256k",
  "-movflags",
  "+faststart",
  file + "-audio.mp4",
]);
console.log(file, "gain", gain, "dB");
