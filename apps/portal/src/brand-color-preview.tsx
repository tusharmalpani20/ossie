import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { brandThemes, brandStates, type BrandTheme, type BrandState } from '@ossie/brand';
import { appearancePresets } from '@ossie/ui/lib/appearance';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { Checkbox } from '@ossie/ui/components/checkbox';
import { Tabs, TabsList, TabsTrigger } from '@ossie/ui/components/tabs';
import { Button } from '@ossie/ui/components/button';
import { colorBrandStudy, colorDirections, svgStudyUri, type StudyColors, type ColorDirection } from './brand-color-study';
import { animateBrandStudy, brandStudyMotionNotes as motionNotes } from './brand-motion-study';
import '@ossie/ui/styles.css';
import './brand-color-preview.css';

const directions = {
  current: { title: 'Current · tonal', description: 'The current three-shade character, for reference.' },
  accent: { title: 'Two-color accents', description: 'The softer body with a contrasting rear arm and suction details.' },
  full: { title: 'Full theme palette', description: 'Primary body, deep shading, soft eyes and contrasting suction details.' },
};
function Swatches({ colors }: { colors?: StudyColors }) {
  return <span className="study-swatches" aria-hidden="true">{colors && [colors.primary, colors.deep, colors.soft, colors.accent].map((color, index) => <i key={index} style={{ background: color }} />)}</span>;
}
function Review() {
  const [theme, setTheme] = useState<BrandTheme>('ossie-pop');
  const [state, setState] = useState<BrandState>('curious');
  const [direction, setDirection] = useState<ColorDirection>('accent');
  const [motion, setMotion] = useState(true);
  const [reduced, setReduced] = useState(true);
  const [palettes, setPalettes] = useState<Partial<Record<BrandTheme, StudyColors>>>({});
  const probes = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const values: Partial<Record<BrandTheme, StudyColors>> = {};
    for (const probe of probes.current!.children) {
      const css = getComputedStyle(probe);
      const read = (token: string) => css.getPropertyValue(token).trim();
      const dark = read('--native-control-color-scheme') === 'dark';
      values[probe.getAttribute('data-ossie-theme') as BrandTheme] = {
        primary: read('--main'), deep: read(dark ? '--background' : '--foreground'), soft: read('--secondary-background'), accent: read('--highlight'), dark,
      };
    }
    setPalettes(values);
  }, []);
  useEffect(() => {
    const pref = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(pref.matches);
    update(); pref.addEventListener('change', update);
    return () => pref.removeEventListener('change', update);
  }, []);
  const colors = palettes[theme];
  function source(selected: ColorDirection, expression: BrandState, kind: 'state' | 'app-icon' | 'favicon' = 'state') {
    const svg = colorBrandStudy(theme, expression, selected, colors!, kind);
    return svgStudyUri(kind === 'state' && motion && !reduced ? animateBrandStudy(svg, expression) : svg);
  }
  return <main className="color-study" data-ossie-theme={theme}>
    <div hidden ref={probes}>{brandThemes.map(id => <div key={id} data-ossie-theme={id} />)}</div>
    <header className="study-heading"><div><p className="study-kicker">Ossie · design exploration</p><h1>A little more color. A little more life.</h1><p>Compare color directions and motion for every expression. These are review options; application branding stays as it is.</p></div><a href="/brand-preview.html">Original review ↗</a></header>
    <section className="study-controls" aria-label="Review controls">
      <label>Theme<Select value={theme} onValueChange={value => value && setTheme(value as BrandTheme)}>
        <SelectTrigger aria-label="Theme"><SelectValue><span className="study-option">{appearancePresets[theme].label}<Swatches colors={colors} /></span></SelectValue></SelectTrigger>
        <SelectContent>{brandThemes.map(id => <SelectItem key={id} value={id}><span className="study-option">{appearancePresets[id].label}<Swatches colors={palettes[id]} /></span></SelectItem>)}</SelectContent>
      </Select></label>
      <label>Expression<Select value={state} onValueChange={value => value && setState(value as BrandState)}>
        <SelectTrigger aria-label="Expression"><SelectValue>{state}</SelectValue></SelectTrigger><SelectContent>{brandStates.map(id => <SelectItem key={id} value={id}>{id}</SelectItem>)}</SelectContent>
      </Select></label>
      <label className="study-motion"><Checkbox checked={motion} onCheckedChange={value => setMotion(value === true)} />Animate all expressions</label>
      {reduced && <p role="status">Reduced motion is active. Artwork stays still.</p>}
    </section>
    {colors && <>
      <div className="study-palette" role="group" aria-label={`${appearancePresets[theme].label} palette`}>{(['primary', 'deep', 'soft', 'accent'] as const).map(role => <div key={role}><span style={{ background: colors[role] }} /><div><strong>{role}</strong><code>{colors[role].toUpperCase()}</code></div></div>)}</div>
      <section className="study-comparison" aria-label="Color direction comparison">{colorDirections.map(value => <article key={value} className={value === direction ? 'study-selected' : ''}>
        <div className="study-art"><img src={source(value, state)} alt={`${directions[value].title}: Ossie ${state}`} width={560} height={600} /></div>
        <h2>{directions[value].title}</h2><p>{directions[value].description}</p>
        <Button variant={direction === value ? 'default' : 'neutral'} aria-pressed={direction === value} onClick={() => setDirection(value)}>{direction === value ? 'Viewing this direction' : 'Explore this direction'}</Button>
      </article>)}</section>
      <section className="study-family"><div className="study-section-heading"><div><h2>The whole character family</h2><p>{directions[direction].title} · {appearancePresets[theme].label}. Each expression has its own motion.</p></div><Tabs value={direction} onValueChange={value => setDirection(value as ColorDirection)}><TabsList aria-label="Color direction">{colorDirections.map(value => <TabsTrigger key={value} value={value}>{value === 'current' ? 'Current' : value === 'accent' ? 'Two-color' : 'Full palette'}</TabsTrigger>)}</TabsList></Tabs></div>
        <div className="study-state-grid">{brandStates.map(expression => <article key={expression}>
          <img src={source(direction, expression)} alt={`Ossie ${expression}`} width={560} height={600} data-study-state={expression} data-study-motion={motion && !reduced} />
          <h3>{expression}</h3><p>{motionNotes[expression]}</p>
          <a href={source(direction, expression)} download={`ossie-study-${theme}-${direction}-${expression}.svg`}>Download SVG</a>
        </article>)}</div>
      </section>
      <section><h2>At navigation and browser-tab sizes</h2><div className="study-sizes">{[16, 32, 40, 64, 128].map(size => <figure key={size}><img src={source(direction, state, size < 40 ? 'favicon' : 'app-icon')} width={size} height={size} alt={`Ossie icon at ${size}px`} /><figcaption>{size}px</figcaption></figure>)}</div></section>
      <footer><p>The shape and expressions stay intact. Dark themes keep pale eyes for readability. Motion is optional and respects reduced-motion preferences.</p><p>Review only · no choice on this page changes saved Organization settings.</p></footer>
    </>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<Review />);
