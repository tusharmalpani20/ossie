import { useEffect, useId, useRef, useState } from 'react';
import {
  Check,
  CirclePlay,
  FileText,
  MousePointer2,
  Pause,
  Play,
  RefreshCw,
  Scan,
  ArrowRight,
  ArrowUpRight,
} from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { IconButton } from '@ossie/ui/components/icon-button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@ossie/ui/components/tabs';
import celebrate from '@ossie/brand/generated/ossie-pop/states/ossie-celebrate.svg';
import './preview.css';

const steps = [
  {
    action: 'Book a hike',
    title: 'Open the Cedar Ridge hike',
    text: 'Check the distance and difficulty, then choose Book a hike.',
    alt: 'A six-mile guided hike to Alpine Lake',
  },
  {
    action: 'Reserve 8:00 AM',
    title: 'Reserve your spot',
    text: 'Choose the free morning departure on June 14.',
    alt: 'Four spots left on the morning hike',
  },
  {
    action: 'Done',
    title: 'Check your meeting point',
    text: 'Meet at the Cedar Ridge trailhead at 8 am. Select Done to finish.',
    alt: 'Booking confirmed for one hiker',
  },
];
const image = (n: number) => '/example/media/asset-' + (n + 1) + '.webp';
type Mode = 'capture' | 'document' | 'demo';

export function Screen({ index, demo, advance }: { index: number; demo: boolean; advance: () => void }) {
  const step = steps[index];
  const prompt = useId();
  return (
    <div className="hike-screen" data-step={index}>
      <img src={image(index)} width="1120" height="630" alt={step.alt} />
      <div className="hike-target">
        <Button
          className="hike-hotspot"
          variant="ghost"
          onClick={advance}
          aria-label={step.action}
          aria-describedby={demo ? prompt : undefined}
        >
          <span className="click-point" key={index}>
            <MousePointer2 fill="currentColor" />
          </span>
        </Button>
        {demo && (
          <span id={prompt} className="guide-prompt">
            {step.text}
          </span>
        )}
      </div>
    </div>
  );
}

function DocumentPreview({ index, select }: { index: number; select: (n: number) => void }) {
  return (
    <>
      <div className="sample-doc">
        <h3>
          <b>{index + 1}</b>
          {steps[index].title}
        </h3>
        <p>{steps[index].text}</p>
        <div className="hike-screen" data-step={index}>
          <img width="1120" height="630" src={image(index)} alt={steps[index].alt} />
          <span className="doc-mark" />
        </div>
      </div>
      <div className="sample-side">
        <h3>Book a hike at Cedar Ridge</h3>
        {steps.map((step, number) => (
          <Button variant="ghost" key={step.title} onClick={() => select(number)} aria-pressed={index === number}>
            <b>{number + 1}</b>
            {step.title}
          </Button>
        ))}
        <a className="text-link" href="/example/guide.html" target="_blank" rel="noopener">
          Read the full guide <ArrowUpRight />
        </a>
      </div>
    </>
  );
}

/** A scripted first pass through three public sample screens. No capture API or user data. */
export function ProductPreview() {
  const [mode, setMode] = useState<Mode>('capture');
  const [index, setIndex] = useState(0);
  const [playback, setPlayback] = useState<'paused' | 'intro' | 'manual'>('paused');
  const playing = playback !== 'paused';
  const root = useRef<HTMLDivElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLHeadingElement>(null);
  const [visibleRatio, setVisibleRatio] = useState(0);
  // Explicit Play also works when a short viewport only shows the top of the example.
  const visible = visibleRatio >= (playback === 'manual' ? 0.001 : 0.45);
  const done = index === steps.length;
  const demo = mode === 'demo';

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const node = root.current!;
    if (!motion.matches) setPlayback('intro');
    const stop = () => setPlayback('paused');
    motion.addEventListener('change', stop);
    const observer = new IntersectionObserver(([entry]) => setVisibleRatio(entry.intersectionRatio), {
      threshold: [0.001, 0.45],
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', stop);
    };
  }, []);

  useEffect(() => {
    if (!playing || !visible) return;
    const timer = window.setTimeout(
      () => {
        if (mode === 'document') {
          if (document.activeElement === playButton.current) focusActiveTab();
          setMode('demo');
          setIndex(0);
          setPlayback('paused');
        } else if (done) {
          setMode('document');
          setIndex(0);
        } else setIndex(index + 1);
      },
      mode === 'document' ? 3500 : done ? 1800 : 3100,
    );
    return () => clearTimeout(timer);
  }, [playing, visible, index, mode, done]);

  function focusActiveTab() {
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus({ preventScroll: true }),
    );
  }
  function pause() {
    setPlayback('paused');
  }
  function show(next: Mode, focus = false) {
    pause();
    setIndex(0);
    setMode(next);
    if (focus) focusActiveTab();
  }
  function advance() {
    pause();
    setIndex(index + 1);
    if (index === steps.length - 1) requestAnimationFrame(() => result.current?.focus({ preventScroll: true }));
  }

  return (
    <div className="try-stage" id="try" ref={root} role="region" aria-label="Try Ossie with a sample hike booking">
      <Tabs value={mode} onValueChange={(next) => show(next as Mode)}>
        <div className="stage-bar">
          <span className="stage-label">
            <i /> Interactive example
          </span>
          <TabsList aria-label="Explore Ossie" onFocus={pause} onPointerDown={pause}>
            <TabsTrigger value="capture">
              <Scan />
              Capture
            </TabsTrigger>
            <TabsTrigger value="document">
              <FileText />
              Document
            </TabsTrigger>
            <TabsTrigger value="demo">
              <CirclePlay />
              Demo
            </TabsTrigger>
          </TabsList>
          <div className="stage-controls">
            {!demo && (
              <IconButton
                ref={playButton}
                variant="ghost"
                label={playing ? 'Pause animation' : 'Play animation'}
                onClick={() => {
                  if (done && !playing) setIndex(0);
                  setPlayback(playing ? 'paused' : 'manual');
                }}
              >
                {playing ? <Pause /> : <Play />}
              </IconButton>
            )}
            <IconButton variant="ghost" label="Restart sample capture" onClick={() => show('capture')}>
              <RefreshCw />
            </IconButton>
          </div>
        </div>
        <TabsContent
          value="document"
          className="sample-layout"
          onFocus={pause}
          onPointerDown={pause}
        >
          <DocumentPreview index={index} select={setIndex} />
        </TabsContent>
        {(['capture', 'demo'] as const).map((value) => (
          <TabsContent
            key={value}
            value={value}
            className="sample-layout"
            onFocus={pause}
            onPointerDown={pause}
          >
            <div className="sample-browser">
              <div className="sample-chrome" aria-hidden="true">
                <i />
                <i />
                <i />
                <span>Summit · Guided hikes</span>
              </div>
              {done ? (
                <div className="sample-finished">
                  <img src={celebrate} alt="" />
                  <h3 tabIndex={-1} ref={result}>
                    {demo ? 'Demo complete!' : 'Three clicks captured!'}
                  </h3>
                  <Button onClick={() => show(demo ? 'demo' : 'document', true)}>
                    {demo ? 'Play again' : 'See the document'}
                    <ArrowRight />
                  </Button>
                </div>
              ) : (
                <Screen index={index} demo={demo} advance={advance} />
              )}
            </div>
            <div className="sample-side" aria-live={playing ? 'off' : 'polite'}>
              <h3>{demo ? 'Book a hike at Cedar Ridge' : 'Try capturing a hike booking'}</h3>
              <p>
                {done
                  ? 'Explore the same steps as a document or a demo.'
                  : 'Follow the purple pointer. No real booking or sign-up.'}
              </p>
              <ol>
                {steps.map((step, i) => (
                  <li key={step.action} data-active={i === index} data-done={i < index}>
                    <b>{i < index ? <Check size={16} /> : i + 1}</b>
                    {demo ? step.title : step.action}
                  </li>
                ))}
              </ol>
              <strong>{demo ? Math.min(index + 1, 3) + ' of 3 screens' : index + ' of 3 steps captured'}</strong>
            </div>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
