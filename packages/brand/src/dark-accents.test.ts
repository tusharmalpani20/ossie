import { expect, test } from 'bun:test';
import { brandDirections, getBrandSvg } from './index';

test('Moonstone floating marks use visible jade rather than dark facial ink in every direction', () => {
  for (const direction of brandDirections) for (const state of ['welcome', 'thinking', 'working', 'resting', 'encourage'] as const) {
    const svg = getBrandSvg({ theme: 'midnight-signal', direction, state, kind: 'state' });
    const accents = svg.slice(svg.indexOf('<g data-part="state-accents"'));
    expect(accents.includes('#92D9C7')).toBe(true);
    expect(accents.includes('#171925') || accents.includes('#3E3067')).toBe(false);
    // The face retains its dark ink and pale eyes; only floating marks change.
    const character = svg.slice(0, svg.indexOf('<g data-part="state-accents"'));
    expect(character.includes(direction === 'full' ? '#171925' : '#3E3067')).toBe(true);
    expect(character.includes('#F8F5FF')).toBe(true);
  }
});
