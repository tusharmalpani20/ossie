import type { BrandState } from '@ossie/brand';

export const brandStudyMotionNotes: Record<BrandState, string> = {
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
  curious: `.study-body{transform-box:view-box;transform-origin:50% 92%;animation:study-curious 4.2s ease-in-out infinite}
@keyframes study-curious{0%,65%,100%{transform:rotate(0)}20%{transform:rotate(-2deg)}42%{transform:rotate(1.6deg)}}`,
  welcome: `.study-wave-arm{transform-box:view-box;transform-origin:359px 401px;animation:study-wave 3.6s ease-in-out infinite}
[data-part^="wave-line-"]{animation:study-greeting 3.6s ease-in-out infinite}
[data-part="wave-line-2"]{animation-delay:.14s}
@keyframes study-wave{0%,58%,100%{transform:rotate(0)}14%,38%{transform:rotate(-7deg)}26%,49%{transform:rotate(5deg)}}
@keyframes study-greeting{0%,58%,100%{opacity:.2}14%,49%{opacity:1}}`,
  thinking: `[data-part="thought-dots"]>*{animation:study-thought 2s ease-in-out infinite}
[data-part="thought-dots"]>:nth-child(2){animation-delay:.25s}
[data-part="thought-dots"]>:nth-child(3){animation-delay:.5s}
@keyframes study-thought{0%,68%,100%{opacity:.22}30%{opacity:1}}`,
  working: `[data-part="activity-dots"]>*{animation:study-working 1.35s ease-in-out infinite}
[data-part="activity-dots"]>:nth-child(2){animation-delay:.18s}
[data-part="activity-dots"]>:nth-child(3){animation-delay:.36s}
@keyframes study-working{0%,70%,100%{opacity:.2}35%{opacity:1}}`,
  celebrate: `.study-body{animation:study-hop 3s ease-in-out infinite}
[data-part="confetti"]{animation:study-confetti 3s ease-in-out infinite}
@keyframes study-hop{0%,60%,100%{transform:translateY(0)}20%{transform:translateY(-10px)}36%{transform:translateY(0)}46%{transform:translateY(-4px)}}
@keyframes study-confetti{0%,60%,100%{opacity:.7;transform:translateY(0)}25%{opacity:1;transform:translateY(-9px)}}`,
  wink: `[data-part="left-closed-eye"]{transform-box:fill-box;transform-origin:center;animation:study-wink 3.8s ease-in-out infinite}
[data-part="state-accents"]{transform-box:fill-box;transform-origin:center;animation:study-sparkle 3.8s ease-in-out infinite}
@keyframes study-wink{0%,12%,36%,100%{transform:scaleY(1)}22%{transform:scaleY(.35)}}
@keyframes study-sparkle{0%,12%,50%,100%{opacity:.45;transform:scale(.8)}25%,38%{opacity:1;transform:scale(1.15)}}`,
  resting: `.study-body{transform-box:view-box;transform-origin:50% 94%;animation:study-breathe 4.8s ease-in-out infinite}
[data-part="sleep-marks"]>*{animation:study-sleep 4.8s ease-in-out infinite}
[data-part="sleep-marks"]>:nth-child(2){animation-delay:.65s}
@keyframes study-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.012,1.018)}}
@keyframes study-sleep{0%,100%{opacity:.45;transform:translateY(0)}50%{opacity:1;transform:translateY(-9px)}}`,
  encourage: `.study-body{animation:study-encourage 4s ease-in-out infinite}
[data-part="encouragement-heart"]{transform-box:fill-box;transform-origin:center;animation:study-heart 2s ease-in-out infinite}
@keyframes study-encourage{0%,65%,100%{transform:translateY(0)}30%{transform:translateY(-4px)}}
@keyframes study-heart{0%,45%,100%{transform:scale(1)}15%{transform:scale(1.15)}28%{transform:scale(1.04)}36%{transform:scale(1.1)}}`,
};

/** Experimental motion for the review page; production assets stay unchanged. */
export function animateBrandStudy(svg: string, state: BrandState): string {
  const range = mascotRange(svg);
  const mascot = svg.slice(range.start, range.end);
  let result: string;
  if (state === 'welcome') {
    // The source arm belongs to one continuous silhouette. Reuse that same
    // complete artwork through masks, rather than moving its cups on their own.
    // The stationary lower join overlaps the moving arm to keep its base sealed.
    const source = mascot.replace('<g ', '<g id="study-welcome-source" ');
    const definitions = `<g>${source}</g>
<clipPath id="study-welcome-arm" clipPathUnits="userSpaceOnUse"><path transform="translate(42 64)" d="M305 310 L325 265 L331 222 L350 170 L460 160 L465 345 L374 374 L348 360 L320 340 Z"/></clipPath>
<mask id="study-welcome-rest" maskUnits="userSpaceOnUse" x="0" y="0" width="560" height="600"><rect width="560" height="600" fill="white"/><path transform="translate(42 64)" d="M305 310 L325 265 L331 222 L350 170 L460 160 L465 300 L310 300 Z" fill="black"/></mask>`;
    const replacement = '<use href="#study-welcome-source" mask="url(#study-welcome-rest)"/><g class="study-wave-arm"><use href="#study-welcome-source" clip-path="url(#study-welcome-arm)"/></g>';
    result = svg.slice(0, range.start) + replacement + svg.slice(range.end);
    result = result.replace('</defs>', `${definitions}</defs>`);
  } else {
    result = svg.slice(0, range.start) + `<g class="study-body">${mascot}</g>` + svg.slice(range.end);
  }
  const style = `<style>${motionCss[state]}
@media (prefers-reduced-motion: reduce){*{animation:none!important}}</style>`;
  return result.replace('<svg ', `<svg data-study-motion="${state}" `).replace('</svg>', `${style}</svg>`);
}
