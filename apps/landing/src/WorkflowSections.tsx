import { portalHost } from './portal-destination';

function CheckIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>;
}

export function WorkflowSections() {
  return <>
    <section className="how wrap" id="how" aria-labelledby="how-title">
      <div className="section-head"><h2 id="how-title">A little capture.<br />A lot less explaining.</h2><p>Keep the know-how out of scattered messages. Give people something clear they can come back to.</p></div>
      <div className="steps">
        <article className="step"><div className="step-label">01 / CAPTURE</div><h3>Do the thing.</h3><p>Walk through the workflow in your browser. Capture the steps as you go.</p><div className="mini-capture" aria-hidden="true"><i className="record-dot" /><span>Recording</span><span>3 steps</span><b className="capture-stop">Finish</b></div></article>
        <article className="step"><div className="step-label">02 / CREATE</div><h3>Make it make sense.</h3><p>Edit the instructions, organize the steps, and choose a Document or a Demo.</p><div className="mini-pages" aria-hidden="true"><span className="mini-page">Document</span><span className="mini-page">Interactive Demo</span></div></article>
        <article className="step"><div className="step-label">03 / SHARE</div><h3>Pass it on.</h3><p>Publish a version and share a link. Put the guide right where people need it.</p><div className="mini-share" aria-hidden="true"><span>{portalHost} / guide</span><b>Copy link</b></div></article>
      </div>
    </section>
    <section className="output-band" id="outputs" aria-labelledby="outputs-title"><div className="wrap">
      <div className="section-head"><h2 id="outputs-title">One workflow.<br />Two ways to show it.</h2><p>Some things are best read. Others make more sense when you click through them.</p></div>
      <div className="output-grid">
        <article className="output-card"><div className="output-type">STEP-BY-STEP DOCUMENTS</div><h3>The explanation they<br />can keep coming back to.</h3><p>Clear instructions and screenshots, in order. Easy to follow at your own pace.</p>
          <div className="paper-scene" aria-hidden="true"><div className="paper"><h4>Invite a teammate</h4><div className="paper-sub">A quick guide for your workspace · 3 steps</div><div className="paper-step"><b className="step-dot">1</b>Open Members</div><div className="paper-shot">Workspace &nbsp; / &nbsp; Members<br /><b>Manage your team</b></div><div className="paper-step"><b className="step-dot">2</b>Create an invitation link</div><div className="paper-shot">Organization role &nbsp; Member<br />Expires in &nbsp; 7 days</div></div></div>
          <div className="output-foot"><CheckIcon />Read, revisit, and share a published version.</div>
        </article>
        <article className="output-card"><div className="output-type">INTERACTIVE DEMOS</div><h3>A little less reading.<br />A little more doing.</h3><p>Guide people through the screen, one interaction at a time. Give every click a clear next step.</p>
          <div className="demo-scene" aria-hidden="true"><div className="demo-window"><div className="demo-window-bar">Your workspace</div><div className="demo-body"><div className="demo-rail"><p>Projects</p><br /><b>Members</b><br /><p>Appearance</p></div><div className="demo-content">Invite your teammate</div></div></div><div className="demo-tooltip"><b>STEP 1 OF 3</b>Open Members to get started.</div></div>
          <div className="output-foot"><CheckIcon />A guided path through the workflow.</div>
        </article>
      </div>
    </div></section>
  </>;
}
