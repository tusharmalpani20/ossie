import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { brandThemes, brandStates, brandLogoVariants, getBrandAsset } from '@ossie/brand';
import { BrandFavicon, OssieIcon, OssieMascot } from '@ossie/brand/components';
import { appearancePresets } from '@ossie/ui/lib/appearance';
import { Button } from '@ossie/ui/components/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';
import { Checkbox } from '@ossie/ui/components/checkbox';
import '@ossie/ui/styles.css';
import './brand-preview.css';

function BrandReview() {
  const [theme, setTheme] = useState<typeof brandThemes[number]>('ossie-pop');
  const [animated, setAnimated] = useState(false);
  return <main className="brand-review" data-ossie-theme={theme}>
    <BrandFavicon theme={theme} />
    <header><OssieIcon size={56} /><div><h1>Ossie brand review</h1><p>All packaged states, icons, and logo variants. This review page is separate from product flows.</p></div></header>
    <section className="brand-review-controls" aria-label="Brand preview controls">
      <label>Theme<Select value={theme} onValueChange={value => { if (value) setTheme(value as typeof theme); }}>
        <SelectTrigger aria-label="Theme"><SelectValue>{appearancePresets[theme].label}</SelectValue></SelectTrigger><SelectContent>
          {brandThemes.map(id => <SelectItem key={id} value={id}>{appearancePresets[id].label}</SelectItem>)}
        </SelectContent></Select></label>
      <label className="brand-review-motion"><Checkbox checked={animated} onCheckedChange={value => setAnimated(value === true)} />Optional motion</label>
      <p>Motion is available for Curious, Thinking, and Celebrate. Your reduced-motion setting takes priority.</p>
    </section>
    <h2>Character states</h2><div className="brand-review-grid">{brandStates.map(state => <article key={state}>
      <OssieMascot state={state} animated={animated} size="min(100%, 180px)" label={`Ossie ${state}`} />
      <h3>{state}</h3><Button variant="neutral" render={<a href={getBrandAsset({ theme, kind: 'state', state })} download={`ossie-${theme}-${state}.svg`} />}>Download SVG</Button>
    </article>)}</div>
    <h2>Icon sizes</h2><div className="brand-review-icons">{[16, 32, 48, 64, 128].map(size => <figure key={size}>
      <img width={size} height={size} src={getBrandAsset({ theme, kind: size < 48 ? 'favicon' : 'app-icon' })} alt={`Ossie at ${size} pixels`} /><figcaption>{size}px</figcaption>
    </figure>)}</div>
    <h2>Logo variants</h2><div className="brand-review-grid">{brandLogoVariants.map(variant => <article key={variant} style={variant.includes('reverse') ? { background: '#171925', color: '#eeeff7' } : undefined}>
      <img className="brand-review-logo" src={getBrandAsset({ theme, kind: 'logo', variant })} alt={`Ossie ${variant} logo`} /><h3>{variant.replaceAll('-', ' ')}</h3>
    </article>)}</div>
    <h2>Theme comparison</h2><div className="brand-review-grid">{brandThemes.map(id => <article key={id} data-ossie-theme={id}>
      <OssieIcon theme={id} size={96} label={`${appearancePresets[id].label} app icon`} /><h3>{appearancePresets[id].label}</h3>
    </article>)}</div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<BrandReview />);
