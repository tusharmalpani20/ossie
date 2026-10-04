import { useState } from 'react';
import { appearancePresetIds, type AppearanceChoice, type SavedAppearanceChoice } from '@ossie/shared';
import { appearancePresets } from '@ossie/ui/lib/appearance';
import { Button } from '@ossie/ui/components/button';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import { Input } from '@ossie/ui/components/input';
import { Tabs, TabsList, TabsTrigger } from '@ossie/ui/components/tabs';

const moods = ['Bold purple studio', 'Colorful editorial party', 'Nocturnal control room', 'Bright sporty daylight', 'Warm paper and craft', 'Calm professional reading'];
export function AppearancePresetCards({ choice, current, scope, disabled, editable, onSelect }: {
  choice: AppearanceChoice; current?: SavedAppearanceChoice; scope: 'internal' | 'publication';
  disabled: boolean; editable: boolean; onSelect: (choice: AppearanceChoice) => void;
}) {
  return <div className="appearance-preset-grid" role="group" aria-label={`${scope === 'internal' ? 'Internal' : 'Publication'} appearance presets`}>
    {appearancePresetIds.map((id, index) => {
      const selected = choice.preset === id;
      const saved = current?.preset === id;
      const contents = <>
        <span className="appearance-card-heading"><strong>{appearancePresets[id].label}</strong>
          <span className="appearance-card-state">{saved ? '✓ Current' : selected ? 'Preview' : ''}</span></span>
        <span className="appearance-card-mood">{moods[index]}</span>
        <span className="appearance-card-sample"><EmptyStateIllustration kind={scope === 'internal' ? 'documents' : 'links'} />
          <span><strong>{scope === 'internal' ? 'No documents yet' : 'Published guide'}</strong><span>Your steps will live here</span></span>
          <span className="appearance-sample-action">{scope === 'internal' ? 'Capture ↗' : 'Read guide ↗'}</span></span>
        <span className="appearance-color-chips" aria-hidden="true"><i /><i /><i /><i /></span>
        {saved && selected && current.fontPair !== choice.fontPair && <span className="appearance-card-state">Font preview</span>}
      </>;
      return <div key={id} data-ossie-theme={id} data-ossie-font-pair={appearancePresets[id].defaultFontPair} className="appearance-preset">
        {editable ? <Button variant="neutral" className="appearance-card" aria-pressed={selected} disabled={disabled}
          aria-label={`${appearancePresets[id].label}${saved ? ', current preset' : ''}${selected && !saved ? ', preview' : ''}`}
          onClick={() => onSelect({ preset: id, fontPair: appearancePresets[id].defaultFontPair })}>{contents}</Button>
          : <div className="appearance-card appearance-readonly-card" data-selected={saved}>{contents}</div>}
      </div>;
    })}
  </div>;
}

/** Synthetic, local samples never mount a public reader or its activity collector. */
export function AppearanceSurfacePreview({ choice, scope }: { choice: AppearanceChoice; scope: 'internal' | 'publication' }) {
  const [surface, setSurface] = useState(scope === 'internal' ? 'Portal' : 'Reader');
  const [step, setStep] = useState(1);
  const surfaces = scope === 'internal' ? ['Portal', 'Editor', 'Extension'] : ['Reader', 'Embed'];
  const selected = surfaces.includes(surface) ? surface : surfaces[0]!;
  return <section className="appearance-preview" aria-label={`${scope === 'internal' ? 'Internal' : 'Publication'} sample preview`}>
    <div className="appearance-preview-title"><h3>{appearancePresets[choice.preset].label}</h3><span>Local sample</span></div>
    <Tabs value={selected} onValueChange={value => setSurface(String(value))}>
      <TabsList aria-label="Preview surface">{surfaces.map(value => <TabsTrigger key={value} value={value}>{value}</TabsTrigger>)}</TabsList>
    </Tabs>
    <div className={`appearance-preview-stage${selected === 'Extension' ? ' appearance-extension-sample' : ''}`} data-ossie-theme={choice.preset} data-ossie-font-pair={choice.fontPair}>
      <div className="appearance-sample-brand"><img src="/brand/ossie-app-icon-64.png" alt="Ossie" /><strong>Ossie / Sample Organization</strong></div>
      {scope === 'publication' ? <>
        <h3>Find a Wikipedia article</h3><p>Seven steps · Published today · {selected === 'Embed' ? 'Embedded guide' : 'Public reader'}</p>
        <article><strong>{step}. {step === 1 ? 'Open Wikipedia' : 'Check article references'}</strong><p>{step === 1 ? 'Use the search field to find a topic and inspect its sources.' : 'Follow a source link to verify the claim.'}</p></article>
        <div className="appearance-sample-actions"><span>Contents · {step} of 7</span><Button onClick={() => setStep(value => value === 1 ? 2 : 1)}>Next step →</Button></div>
      </> : selected === 'Editor' ? <>
        <h3>Research guide</h3><p>Document Draft · Sample editor</p>
        <label htmlFor="appearance-sample-title">Step title</label><Input id="appearance-sample-title" value="Find a Wikipedia article" readOnly />
        <article><strong>Check the sources</strong><p>Keep each instruction clear and easy to follow.</p></article>
        <Button onClick={() => setSurface('Portal')}>Back to sample workspace</Button>
      </> : selected === 'Extension' ? <>
        <h3>Ready to capture</h3><p>Sample Organization / Research</p>
        <article><strong>Your capture stays in its Project</strong><p>Record browser steps, then review the Draft.</p></article>
        <Button onClick={() => setSurface('Editor')}>Review sample Draft</Button>
      </> : <>
        <h3>Research guide</h3><p>Keep your team’s process clear, from first capture to final share.</p>
        <article><strong>Find a Wikipedia article and check its sources</strong><p>Document Draft · 7 steps · Edited today</p></article>
        <article><strong>Project media library</strong><p>4 captured screenshots · Original source retained</p></article>
        <Button onClick={() => setSurface('Editor')}>Open sample Draft →</Button>
      </>}
    </div>
  </section>;
}
