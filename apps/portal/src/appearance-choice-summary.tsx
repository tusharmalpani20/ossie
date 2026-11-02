import type { AppearanceChoice, SavedAppearanceChoice } from '@ossie/shared';
import { appearanceFontPairs, appearancePresets } from '@ossie/ui/lib/appearance';

/** Show staged styling without presenting it as an applied Organization setting. */
export function AppearanceChoiceSummary({ scope, saved, choice = saved }: {
  scope: 'internal' | 'publication'; saved: SavedAppearanceChoice; choice?: AppearanceChoice;
}) {
  const fonts = appearanceFontPairs[choice.fontPair];
  const staged = choice.preset !== saved.preset || choice.fontPair !== saved.fontPair;
  return <article className="appearance-current-card" data-appearance-state={staged ? 'preview' : 'saved'} data-ossie-theme={choice.preset} data-ossie-font-pair={choice.fontPair}>
    <div className="appearance-card-heading"><h2>{scope === 'internal' ? 'Internal app' : 'Publication'}</h2><span className="appearance-card-state">{staged ? 'Preview · not saved' : '✓ Saved'}</span></div>
    <div className="appearance-saved-choice"><strong className="appearance-current-theme">{appearancePresets[choice.preset].label}</strong>
      <span className="appearance-color-chips" aria-hidden="true"><i/><i/><i/><i/></span></div>
    <p className="appearance-saved-fonts">{fonts.display.family.replace(/ Variable$/, '')} / {fonts.body.family.replace(/ Variable$/, '')}</p>
    {staged && <p className="appearance-saved-baseline">Saved: {appearancePresets[saved.preset].label} · {appearanceFontPairs[saved.fontPair].label}</p>}
    <p className="sr-only">{saved.savedBy ? `Saved by ${saved.savedBy.name}` : 'Initial Organization appearance'} · <time dateTime={saved.savedAt}>{new Date(saved.savedAt).toLocaleString()}</time></p>
  </article>;
}
