import { useEffect, useState, type ReactNode } from 'react';
import { Check, ChevronDown, FileText, Pause, Play, RotateCcw, Save } from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Checkbox } from '@ossie/ui/components/checkbox';
import icon from '@ossie/brand/generated/ossie-pop/icons/ossie-app-icon-lilac.svg';
import wink from '@ossie/brand/generated/ossie-pop/states/ossie-wink.svg';
import { portalUrl } from './portal-destination';
import './capture.css';

const actions = ['Book a hike', 'Reserve 8:00 AM', 'Done'];
type Phase = 'ready' | 'recording' | 'paused' | 'review' | 'saved';

// Simulate the extension with public images only. No tab access or real recording.
function Recorder() {
  const [phase, setPhase] = useState<Phase>('ready');
  const [count, setCount] = useState(0);
  const [included, setIncluded] = useState<boolean[]>([]);
  const active = phase === 'recording' || phase === 'paused';
  const kept = included.filter(Boolean).length;

  useEffect(() => {
    if (phase !== 'recording' || count >= actions.length) return;
    const timer = window.setTimeout(() => setCount(count + 1), 1700);
    return () => window.clearTimeout(timer);
  }, [phase, count]);

  const title = {
    ready: 'Book a hike at Cedar Ridge',
    recording: 'Recording the sample',
    paused: 'Capture paused',
    review: 'Choose which steps to keep',
    saved: 'Private draft ready',
  }[phase];
  const detail = {
    ready: 'Try a recording with three sample clicks.',
    recording: `${count} of 3 clicks captured`,
    paused: `${count} of 3 clicks captured`,
    review: `${kept} of ${count} selected`,
    saved: `${kept} ${kept === 1 ? 'step' : 'steps'} in this sample. Nothing was uploaded.`,
  }[phase];

  function advance() {
    if (phase === 'ready') {
      setCount(1);
      setPhase('recording');
    } else if (active) {
      setIncluded(Array(count).fill(true));
      setPhase('review');
    } else if (phase === 'review') {
      setPhase('saved');
    } else {
      setPhase('ready');
    }
  }

  return <div className="recorder-art">
    <div className="recorder" role="group" aria-label="Ossie Capture simulation" data-phase={phase}>
      <div className="recorder-head">
        <img src={icon} width="30" height="30" loading="lazy" alt="" />
        Ossie Capture <span>Sample</span>
      </div>
      <div className="recorder-body">
        <div role="status" aria-atomic="true">
          <h3>{title}</h3>
          <p>{detail}</p>
        </div>
        {phase === 'ready' || phase === 'saved' ?
          <div className="recorder-deck">
            {phase === 'ready' ? actions.map((action, i) =>
              <img key={action} src={`/example/media/asset-${i + 1}.webp`} loading="lazy" alt="" />) :
              <img className="recorder-wink" src={wink} alt="" />}
          </div> :
          <ol className="recorder-list">
            {actions.slice(0, count).map((action, i) =>
              <li key={action} data-excluded={phase === 'review' && !included[i]}>
                <img src={`/example/media/asset-${i + 1}.webp`} width="72" height="41" alt="" />
                <span>{action}</span>
                {phase === 'review' && <Checkbox aria-label={`Include “${action}”`} checked={included[i]}
                  onCheckedChange={value => setIncluded(items => items.map((item, n) => i === n ? value : item))} />}
              </li>)}
          </ol>}
        <div className="recorder-actions">
          {active && <IconButton variant="neutral" label={phase === 'paused' ? 'Resume capture' : 'Pause capture'}
            onClick={() => setPhase(phase === 'paused' ? 'recording' : 'paused')}>
            {phase === 'paused' ? <Play /> : <Pause />}
          </IconButton>}
          <Button variant="noShadow" disabled={phase === 'review' && kept === 0} onClick={advance}>
            {phase === 'ready' ? <><FileText />Start sample capture</> :
              active ? <><Check />Finish &amp; review</> :
              phase === 'review' ? <><Save />Save sample draft</> :
              <><RotateCcw />Try again</>}
          </Button>
        </div>
      </div>
    </div>
  </div>;
}

export function Capture({ children }: { children: ReactNode }) {
  return <section id="how" className="capture-story" aria-labelledby="capture-heading">
    <div className="wrap capture-layout">
      <div className="capture-copy">
        <h2 id="capture-heading">Just work.<br />Ossie takes notes.</h2>
        <p>Choose a project in the Ossie Capture browser extension. Turn captured clicks into illustrated steps for a document or screens for a demo.</p>
        <p>Pause to skip a detour. Review, reorder or retake a step before saving your private draft.</p>
        {children}
        <details>
          <summary>Install Ossie Capture <ChevronDown aria-hidden="true" size={18} /></summary>
          <ol>
            <li>Sign in and open <a href={new URL('/?tab=profile', portalUrl).href}>My profile</a>. Download the Ossie Capture ZIP and extract it.</li>
            <li>In Chrome, open <code>chrome://extensions</code>. Enable Developer mode, choose <strong>Load unpacked</strong> and select the extracted folder.</li>
            <li>Open Ossie Capture, connect to your Ossie server and sign in. Choose your organization and project.</li>
          </ol>
          <p>Screenshots upload as you record. Pause before opening anything private.</p>
        </details>
      </div>
      <Recorder />
    </div>
  </section>;
}
