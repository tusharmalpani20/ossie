import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { brandThemes, brandStates, brandDirections, brandThemeColors, type BrandDirection, brandLogoVariants, getBrandAsset } from '@ossie/brand';
import { BrandFavicon, OssieIcon, OssieMascot } from '@ossie/brand/components';
import { appearancePresets } from '@ossie/ui/lib/appearance';
import { Button } from '@ossie/ui/components/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { Checkbox } from '@ossie/ui/components/checkbox';
import '@ossie/ui/styles.css';
import './brand-preview.css';

function BrandReview() {
  const [theme, setTheme] = useState<typeof brandThemes[number]>('ossie-pop');
  const [direction, setDirection] = useState<BrandDirection>('full');
  const [animated, setAnimated] = useState(false);
  return <main className="brand-review" data-ossie-theme={theme}>
    <BrandFavicon theme={theme} direction={direction} />
    <header><OssieIcon direction={direction} size={56} /><div><h1>Ossie brand review</h1><p>Full palette by default, all three color directions, and eight optional animations. This review page is separate from product flows.</p></div></header>
    <section className="brand-review-controls" aria-label="Brand preview controls">
      <label>Theme<Select value={theme} onValueChange={value => { if (value) setTheme(value as typeof theme); }}>
        <SelectTrigger aria-label="Theme"><SelectValue>{appearancePresets[theme].label}<span className="brand-theme-swatches" aria-hidden="true">{['primary', 'deep', 'soft', 'accent'].map(role => <i key={role} style={{ background: brandThemeColors[theme][role as 'primary'] }} />)}</span></SelectValue></SelectTrigger><SelectContent>
          {brandThemes.map(id => <SelectItem key={id} value={id}>{appearancePresets[id].label}<span className="brand-theme-swatches" aria-hidden="true">{(['primary', 'deep', 'soft', 'accent'] as const).map(role => <i key={role} style={{ background: brandThemeColors[id][role] }} />)}</span></SelectItem>)}
        </SelectContent></Select></label>
      <label>Color direction<Select value={direction} onValueChange={value => value && setDirection(value as BrandDirection)}>
        <SelectTrigger aria-label="Color direction"><SelectValue>{direction === 'full' ? 'Full palette · default' : direction === 'accent' ? 'Two-color accents' : 'Current tonal'}</SelectValue></SelectTrigger>
        <SelectContent>{brandDirections.map(value => <SelectItem key={value} value={value}>{value === 'full' ? 'Full palette · default' : value === 'accent' ? 'Two-color accents' : 'Current tonal'}</SelectItem>)}</SelectContent>
      </Select></label>
      <label className="brand-review-motion"><Checkbox checked={animated} onCheckedChange={value => setAnimated(value === true)} />Optional motion</label>
      <p>Motion is available for all eight expressions. Your reduced-motion setting takes priority.</p>
    </section>
    <h2>Character states</h2><div className="brand-review-grid">{brandStates.map(state => <article key={state}>
      <OssieMascot direction={direction} state={state} animated={animated} size="min(100%, 180px)" label={`Ossie ${state}`} />
      <h3>{state}</h3><Button variant="neutral" render={<a href={getBrandAsset({ theme, direction, kind: 'state', state })} download={`ossie-${theme}-${state}.svg`} />}>Download SVG</Button>
    </article>)}</div>
    <h2>Icon sizes</h2><div className="brand-review-icons">{[16, 32, 48, 64, 128].map(size => <figure key={size}>
      <img width={size} height={size} src={getBrandAsset({ theme, direction, kind: size < 48 ? 'favicon' : 'app-icon' })} alt={`Ossie at ${size} pixels`} /><figcaption>{size}px</figcaption>
    </figure>)}</div>
    <h2>Logo variants</h2><div className="brand-review-grid">{brandLogoVariants.map(variant => <article key={variant} style={variant.includes('reverse') ? { background: '#171925', color: '#eeeff7' } : undefined}>
      <img className="brand-review-logo" src={getBrandAsset({ theme, direction, kind: 'logo', variant })} alt={`Ossie ${variant} logo`} /><h3>{variant.replaceAll('-', ' ')}</h3>
    </article>)}</div>
    <h2>Theme comparison</h2><div className="brand-review-grid">{brandThemes.map(id => <article key={id} data-ossie-theme={id}>
      <OssieIcon theme={id} direction={direction} size={96} label={`${appearancePresets[id].label} app icon`} /><h3>{appearancePresets[id].label}</h3>
    </article>)}</div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<BrandReview />);
