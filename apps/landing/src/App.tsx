import { useEffect } from 'react';
import { ArrowRight, ChevronDown, Menu as MenuIcon } from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { Menu, MenuTrigger, MenuContent, MenuItem } from '@ossie/ui/components/menu';
import { TooltipProvider } from '@ossie/ui/components/tooltip';
import logo from '@ossie/brand/generated/ossie-pop/logos/ossie-logo-horizontal.svg';
import welcome from '@ossie/brand/generated/ossie-pop/animated/ossie-welcome-animated.svg';
import welcomeStill from '@ossie/brand/generated/ossie-pop/states/ossie-welcome.svg';
import celebrate from '@ossie/brand/generated/ossie-pop/animated/ossie-celebrate-animated.svg';
import celebrateStill from '@ossie/brand/generated/ossie-pop/states/ossie-celebrate.svg';
import { ProductPreview } from './ProductPreview';
import { Film } from './Film';
import { WorkflowSections } from './WorkflowSections';
import { portalSignInUrl, portalUrl } from './portal-destination';

const product = [
  ['Try Ossie', '#try'],
  ['Browser capture', '#how'],
  ['Documents & demos', '#outputs'],
  ['Screenshot editor', '#edit'],
  ['Collaboration & analytics', '#teams'],
  ['Agent connections', '#agents'],
];
const resources = [
  ['Sample document', '/example/guide.html'],
  ['Sample PDF', '/example/guide.pdf'],
  ['Self-hosting', '#control'],
  ['FAQ', '#faq'],
];
const footerLinks = {
  Product: product,
  Resources: resources,
  Workspace: [
    ['Sign in', portalSignInUrl],
    ['Get started', portalUrl],
    ['Use cases', '#examples'],
  ],
};

function NavigationMenu({ name, items }: { name?: string; items: string[][] }) {
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="ghost" size={name ? 'default' : 'icon'} aria-label={name || 'Navigation'} />}
      >
        {name ? (
          <>
            {name}
            <ChevronDown />
          </>
        ) : (
          <MenuIcon />
        )}
      </MenuTrigger>
      <MenuContent align={name ? 'start' : 'end'}>
        {items.map(([label, href]) => (
          <MenuItem key={label} nativeButton={false} render={<a href={href} />}>
            {label}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
function Brand() {
  return (
    <a href="#top" aria-label="Ossie home">
      <img className="brand" src={logo} alt="Ossie" width="129" height="42" />
    </a>
  );
}
function Start({ label = 'Get started' }: { label?: string }) {
  return (
    <Button nativeButton={false} role="link" render={<a href={portalUrl} />} className="action">
      {label}
      <ArrowRight />
    </Button>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="hero">
      <div className="intro wrap">
        <svg className="doodle" viewBox="0 0 230 205" fill="none" aria-hidden="true">
          <path
            className="doodle-trail"
            d="M3 180C98 232 169 123 85 127C16 130 82 210 147 83"
            stroke="currentColor"
            strokeWidth="3"
            strokeDasharray="7 10"
            strokeLinecap="round"
          />
          <g stroke="currentColor" strokeWidth="3.5" strokeLinejoin="round">
            <g className="doodle-pointer">
              <path d="M141 22L205 55L177 64L160 91Z" fill="currentColor" transform="translate(2 5)" />
              <path d="M141 22L205 55L177 64L160 91Z" fill="var(--highlight)" />
            </g>
            <path
              className="doodle-sparkle"
              d="M58 28Q60 51 78 53Q60 55 58 77Q55 55 37 53Q55 51 58 28Z"
              fill="var(--demo-card)"
            />
            <path className="doodle-rays" d="M125 28l-17 -5m24 -12 -9 -10" strokeLinecap="round" />
          </g>
        </svg>
        <picture>
          <source media="(prefers-reduced-motion: reduce)" srcSet={welcomeStill} />
          <img src={welcome} className="hello" width="178" height="191" alt="" />
        </picture>
        <h1 id="hero-title">
          Show it once.
          <br />
          <span>
            Make it easy to{' '}
            <em>
              follow.
              <svg viewBox="0 0 260 24" fill="none" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d="M5 18Q98 -3 254 12Q148 9 77 20"
                  stroke="var(--highlight)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </em>
          </span>
        </h1>
        <p>
          Capture a workflow in your browser. Turn it into a step‑by‑step guide or a clickable demo your team can
          follow.
        </p>
        <div className="actions">
          <Start />
          <Film />
        </div>
      </div>
      <ProductPreview />
    </section>
  );
}

export function App() {
  useEffect(() => {
    // A direct link can arrive before React has rendered the section IDs.
    const id = location.hash.slice(1);
    if (id && !window.scrollY) document.getElementById(id)?.scrollIntoView({ behavior: 'instant' });
  }, []);

  return (
    <TooltipProvider>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header id="top">
        <nav className="nav wrap" aria-label="Main navigation">
          <Brand />
          <div className="nav-links">
            <NavigationMenu name="Product" items={product} />
            <a href="#how">How it works</a>
            <a href="#examples">Use cases</a>
            <NavigationMenu name="Resources" items={resources} />
          </div>
          <div className="nav-actions">
            <a href={portalSignInUrl}>Sign in</a>
            <Start />
            <div className="mobile-menu">
              <NavigationMenu
                items={[...product, ['Use cases', '#examples'], ...resources, ['Sign in', portalSignInUrl]]}
              />
            </div>
          </div>
        </nav>
      </header>
      <main id="main">
        <Hero />
        <WorkflowSections />
        <section className="closing">
          <div className="wrap">
            <picture>
              <source media="(prefers-reduced-motion: reduce)" srcSet={celebrateStill} />
              <img src={celebrate} alt="" width="142" height="152" loading="lazy" />
            </picture>
            <h2>What will you show first?</h2>
            <Start label="Create your first guide" />
          </div>
        </section>
      </main>
      <footer className="wrap">
        <div>
          <Brand />
          <small>© {new Date().getFullYear()} Ossie</small>
        </div>
        {Object.entries(footerLinks).map(([heading, links]) => (
          <nav key={heading} aria-label={heading}>
            <strong>{heading}</strong>
            {links.map(([name, href]) => (
              <a key={name} href={href}>
                {name}
              </a>
            ))}
          </nav>
        ))}
      </footer>
    </TooltipProvider>
  );
}
