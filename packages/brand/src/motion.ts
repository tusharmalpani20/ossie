import type { BrandState } from './states';

export const brandMotionNotes: Record<BrandState, string> = {
  curious: 'A gentle, curious sway.',
  welcome: 'The raised arm waves, with greeting lines.',
  thinking: 'Thought bubbles blink in sequence.',
  working: 'Activity dots blink in sequence.',
  celebrate: 'A small happy hop and floating confetti.',
  wink: 'A playful squeeze and twinkling sparkle.',
  resting: 'Slow breathing with drifting sleep marks.',
  encourage: 'A reassuring lift and a softly beating heart.',
};

/** Locate the trusted source mascot without rewriting its nested path geometry. */
function mascotRange(svg: string) {
  const start = svg.indexOf('<g data-part="mascot"');
  if (start < 0) throw new Error('The motion study needs the supplied mascot group.');
  const tags = /<g\b[^>]*>|<\/g>/g;
  tags.lastIndex = start;
  let depth = 0;
  for (let tag = tags.exec(svg); tag; tag = tags.exec(svg)) {
    depth += tag[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return { start, end: tags.lastIndex };
  }
  throw new Error('The supplied mascot group is incomplete.');
}

const motionCss: Record<BrandState, string> = {
  curious: `.brand-motion-body{transform-box:view-box;transform-origin:50% 92%;animation:brand-motion-curious 4.2s ease-in-out infinite}
@keyframes brand-motion-curious{0%,65%,100%{transform:rotate(0)}20%{transform:rotate(-2deg)}42%{transform:rotate(1.6deg)}}`,
  welcome: `[data-part^="wave-line-"]{animation:brand-greeting 3.6s ease-in-out infinite}
[data-part="wave-line-2"]{animation-delay:.14s}
@keyframes brand-greeting{0%,58%,100%{opacity:.2}14%,49%{opacity:1}}`,
  thinking: `[data-part="thought-dots"]>*{animation:brand-motion-thought 2s ease-in-out infinite}
[data-part="thought-dots"]>:nth-child(2){animation-delay:.25s}
[data-part="thought-dots"]>:nth-child(3){animation-delay:.5s}
@keyframes brand-motion-thought{0%,68%,100%{opacity:.22}30%{opacity:1}}`,
  working: `[data-part="activity-dots"]>*{animation:brand-motion-working 1.35s ease-in-out infinite}
[data-part="activity-dots"]>:nth-child(2){animation-delay:.18s}
[data-part="activity-dots"]>:nth-child(3){animation-delay:.36s}
@keyframes brand-motion-working{0%,70%,100%{opacity:.2}35%{opacity:1}}`,
  celebrate: `.brand-motion-body{animation:brand-motion-hop 3s ease-in-out infinite}
[data-part="confetti"]{animation:brand-motion-confetti 3s ease-in-out infinite}
@keyframes brand-motion-hop{0%,60%,100%{transform:translateY(0)}20%{transform:translateY(-10px)}36%{transform:translateY(0)}46%{transform:translateY(-4px)}}
@keyframes brand-motion-confetti{0%,60%,100%{opacity:.7;transform:translateY(0)}25%{opacity:1;transform:translateY(-9px)}}`,
  wink: `[data-part="left-closed-eye"]{transform-box:fill-box;transform-origin:center;animation:brand-motion-wink 3.8s ease-in-out infinite}
[data-part="state-accents"]{transform-box:fill-box;transform-origin:center;animation:brand-motion-sparkle 3.8s ease-in-out infinite}
@keyframes brand-motion-wink{0%,12%,36%,100%{transform:scaleY(1)}22%{transform:scaleY(.35)}}
@keyframes brand-motion-sparkle{0%,12%,50%,100%{opacity:.45;transform:scale(.8)}25%,38%{opacity:1;transform:scale(1.15)}}`,
  resting: `.brand-motion-body{transform-box:view-box;transform-origin:50% 94%;animation:brand-motion-breathe 4.8s ease-in-out infinite}
[data-part="sleep-marks"]>*{animation:brand-motion-sleep 4.8s ease-in-out infinite}
[data-part="sleep-marks"]>:nth-child(2){animation-delay:.65s}
@keyframes brand-motion-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.012,1.018)}}
@keyframes brand-motion-sleep{0%,100%{opacity:.45;transform:translateY(0)}50%{opacity:1;transform:translateY(-9px)}}`,
  encourage: `.brand-motion-body{animation:brand-motion-encourage 4s ease-in-out infinite}
[data-part="encouragement-heart"]{transform-box:fill-box;transform-origin:center;animation:brand-motion-heart 2s ease-in-out infinite}
@keyframes brand-motion-encourage{0%,65%,100%{transform:translateY(0)}30%{transform:translateY(-4px)}}
@keyframes brand-motion-heart{0%,45%,100%{transform:scale(1)}15%{transform:scale(1.15)}28%{transform:scale(1.04)}36%{transform:scale(1.1)}}`,
};

const smoothstep = (value: number) => {
  const clamped = Math.max(0, Math.min(1, value));
  return clamped * clamped * (3 - 2 * clamped);
};

/** Bend the existing continuous arm, rather than cutting or duplicating it.
 * The head ends before x=340; the arm joins the body at y=360. A smooth spatial
 * falloff leaves both regions stationary and moves all arm paint/clip paths by
 * the same field. CSS interpolates corresponding control points together.
 */
function wavePath(path: string, displacement: number) {
  return path.replace(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g, (pair, xText: string, yText: string) => {
    const x = Number(xText), y = Number(yText);
    const amount = smoothstep((x - 340) / 25) * smoothstep((360 - y) / 170);
    return amount === 0 ? pair : `${Number((x + displacement * amount).toFixed(3))} ${yText}`;
  });
}

function welcomeWave(svg: string) {
  const rules: string[] = [];
  let index = 0;
  const result = svg.replace(/<path\b[^>]*>/g, tag => {
    if (/data-part="wave-line-/.test(tag)) return tag;
    const path = /\bd="([^"]+)"/.exec(tag)?.[1];
    if (!path) return tag;
    const left = wavePath(path, -17), right = wavePath(path, 14);
    if (left === path && right === path) return tag;
    const name = `brand-arm-${index++}`;
    rules.push(`.${name}{animation:${name} 3.6s ease-in-out infinite}`,
      `@keyframes ${name}{0%,58%,100%{d:path("${path}")}14%,38%{d:path("${left}")}26%,49%{d:path("${right}")}}`);
    return tag.replace('<path ', `<path class="${name}" `);
  });
  return result.replace('</svg>', `<style>${rules.join('\n')}</style></svg>`);
}

/** Optional image-isolated motion for the shared mascot family. */
export function animateBrandSvg(svg: string, state: BrandState): string {
  const range = mascotRange(svg);
  const mascot = svg.slice(range.start, range.end);
  let result: string;
  if (state === 'welcome') {
    result = welcomeWave(svg);
  } else {
    result = svg.slice(0, range.start) + `<g class="brand-motion-body">${mascot}</g>` + svg.slice(range.end);
  }
  const style = `<style>${motionCss[state]}
@media (prefers-reduced-motion: reduce){*{animation:none!important}}</style>`;
  return result.replace('<svg ', `<svg data-brand-motion="${state}" `).replace('</svg>', `${style}</svg>`);
}
