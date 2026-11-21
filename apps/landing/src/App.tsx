import { Button } from '@ossie/ui/components/button';
import logo from '@ossie/brand/generated/ossie-pop/logos/ossie-logo-horizontal.svg';
import celebrate from '@ossie/brand/generated/ossie-pop/animated/ossie-celebrate-animated.svg';
import celebrateStill from '@ossie/brand/generated/ossie-pop/states/ossie-celebrate.svg';
import { ProductPreview } from './ProductPreview';
import { WorkflowSections } from './WorkflowSections';
import { portalSignInUrl, portalUrl } from './portal-destination';

export function ArrowIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>;
}

export function App() {
  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <header>
      <nav className="nav wrap" aria-label="Main navigation">
        <a href="#" aria-label="Ossie home"><img className="brand" src={logo} alt="Ossie" width="134" height="51" /></a>
        <div className="nav-links"><a href="#how">How it works</a><a href="#outputs">Documents &amp; Demos</a></div>
        <div className="nav-actions">
          <a className="signin" href={portalSignInUrl}>Sign in</a>
          <StartLink />
        </div>
      </nav>
    </header>
    <main id="main">
      <section className="hero wrap" aria-labelledby="hero-title">
        <div className="hero-copy">
          <div className="eyebrow"><span className="dot" />A clearer way to share how-to.</div>
          <h1 id="hero-title">Show it once.<br /><span className="headline-accent">Make it easy<br />to follow.</span></h1>
          <p>Capture a workflow in your browser. Turn it into a step-by-step Document or an interactive Demo, then share it with your team.</p>
          <div className="hero-actions">
            <StartLink />
            <Button nativeButton={false} render={<a href="#how" />} role="link" variant="ghost" className="btn btn-plain">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m9 6 8 6-8 6V6Z" /></svg>
              See how it works
            </Button>
          </div>
          <p className="hero-note">For the handovers, onboarding, and “how do I…?” moments.</p>
        </div>
        <ProductPreview />
      </section>
      <div className="use-strip wrap"><span>Made for the moments you explain work.</span><b>Team onboarding</b><i /><b>Customer walkthroughs</b><i /><b>Everyday handovers</b></div>
      <WorkflowSections />
      <section className="closing" aria-labelledby="closing-title">
        <div className="closing-inner wrap">
          <div className="closing-title">
            <picture>
              <source media="(prefers-reduced-motion: reduce)" srcSet={celebrateStill} />
              <img src={celebrate} alt="" width={126} height={135} />
            </picture>
            <div className="closing-copy"><h2 id="closing-title">A clearer guide.<br />One less repeat explanation.</h2><p>Give your next “here’s how” a place to live.</p></div>
          </div>
          <StartLink label="Get started with Ossie" />
        </div>
      </section>
    </main>
    <footer className="footer wrap">
      <a href="#" aria-label="Ossie home"><img className="brand" src={logo} alt="Ossie" width="108" height="42" /></a>
      <nav className="footer-links" aria-label="Footer navigation"><a href="#how">How it works</a><a href="#outputs">Documents &amp; Demos</a><a href={portalSignInUrl}>Sign in</a></nav>
      <span className="footer-note">© {new Date().getFullYear()} Ossie · Capture. Create. Share.</span>
    </footer>
  </>;
}

function StartLink({ label = 'Get started' }: { label?: string }) {
  return <Button nativeButton={false} render={<a href={portalUrl} />} role="link" variant="noShadow" className="btn btn-primary">{label} <ArrowIcon /></Button>;
}
