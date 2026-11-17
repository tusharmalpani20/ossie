import { useState } from 'react';
import { portalHost } from './portal-destination';
import { Button } from '@ossie/ui/components/button';
import appIcon from '@ossie/brand/generated/ossie-pop/icons/ossie-app-icon-light.svg';
import welcome from '@ossie/brand/generated/ossie-pop/animated/ossie-welcome-animated.svg';
import welcomeStill from '@ossie/brand/generated/ossie-pop/states/ossie-welcome.svg';

/** An illustrative capture, not an invitation form connected to the portal. */
export function ProductPreview() {
  const [output, setOutput] = useState<'doc' | 'demo'>('doc');
  return <div className="hero-visual">
    <span className="scene-note">A few clicks. A clear guide.</span>
    <div className="browser" aria-hidden="true">
      <div className="browser-bar"><i /><i /><i /><span>{portalHost}</span></div>
      <div className="browser-inner">
        <aside className="mini-sidebar">
          <div className="mini-brand"><img src={appIcon} alt="" width={40} height={40} />Ossie</div>
          <div className="mini-nav">Projects</div><div className="mini-nav active">Members</div><div className="mini-nav">Appearance</div>
        </aside>
        <div className="mini-main">
          <div className="mini-breadcrumb">Workspace / Invitations</div>
          <h3>Create an invitation</h3><p>Invite a teammate to your Organization.</p>
          <div className="mini-label">Organization role</div>
          <div className="mini-field">Member <svg width="10" height="10" viewBox="0 0 12 12"><path d="m2 4 4 4 4-4" fill="none" stroke="currentColor" /></svg></div>
          <div className="mini-label">Expires in</div><div className="mini-field">7 days</div>
          <span className="mini-button">Create invitation link</span>
          <div className="capture-cursor"><svg width="32" height="40" viewBox="0 0 28 36" fill="none"><path d="m3 2 22 19-11 1-5 11-6-31Z" fill="currentColor" stroke="#fff" strokeWidth="2" /></svg><b>3 steps captured</b></div>
        </div>
      </div>
    </div>
    <div className="preview-card" id="hero-preview">
      <div className="preview-top">
        <span className="mini-pill">Ready to share</span>
        <div className="preview-tabs" role="group" aria-label="Illustrative workflow format">
          <Button variant="ghost" className="output-toggle" aria-pressed={output === 'doc'} aria-controls="workflow-output" onClick={() => setOutput('doc')}>Doc</Button>
          <Button variant="ghost" className="output-toggle" aria-pressed={output === 'demo'} aria-controls="workflow-output" onClick={() => setOutput('demo')}>Demo</Button>
        </div>
      </div>
      <strong>Invite a teammate</strong>
      <div id="workflow-output" aria-live="polite" aria-atomic="true">
        {output === 'doc' ? <div className="preview-steps">
          <span><i className="step-dot">1</i>Open Members</span>
          <span><i className="step-dot">2</i>Create an invitation link</span>
          <span><i className="step-dot">3</i>Share it with your teammate</span>
        </div> : <div className="mini-demo-instruction"><span className="mini-pill">1 of 3</span><p>Start by opening Members.</p><span className="demo-next">Next step</span></div>}
      </div>
    </div>
    <span className="mascot-disc" aria-hidden="true" />
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcSet={welcomeStill} />
      <img className="mascot-hello" src={welcome} alt="" width={133} height={143} />
    </picture>
    <span className="visual-caption">Illustrative workflow preview · Document and Demo views</span>
  </div>;
}
