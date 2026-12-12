import { lazy, Suspense, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  CirclePlay,
  CodeXml,
  Download,
  FileText,
  Link2,
  MousePointer2,
  RotateCcw,
  Users,
  Workflow,
} from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@ossie/ui/components/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@ossie/ui/components/tabs';
import curious from '@ossie/brand/generated/ossie-pop/states/ossie-curious.svg';
import { Capture } from './Capture';
import { Film } from './Film';
import { Screen } from './ProductPreview';
import './story.css';

// Standalone examples keep the marketing site usable without a live portal or public link.
function DemoSample() {
  const [step, setStep] = useState(-1);
  const [start, setStart] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  function change(next: number) {
    setStep(next);
    requestAnimationFrame(() => panel.current?.querySelector('button')?.focus({ preventScroll: true }));
  }
  function jump(to: number) {
    setStart(to);
    change(to);
  }
  return (
    <div ref={panel}>
      {step < 0 || step === 3 ? (
        <div className="demo-choice">
          <img src={curious} alt="" width="110" height="118" />
          {step === 3 ? (
            <>
              <h3>See you on the trail!</h3>
              <Button onClick={() => change(-1)}>
                <RotateCcw />
                Play again
              </Button>
            </>
          ) : (
            <>
              <h3>Where would you like to start?</h3>
              <Button onClick={() => jump(0)}>
                Book a hike
                <ArrowRight />
              </Button>
              <Button variant="outline" onClick={() => jump(2)}>
                I already booked
              </Button>
            </>
          )}
        </div>
      ) : (
        <>
          <Screen index={step} demo advance={() => change(step + 1)} />
          <div className="demo-progress">
            <Button variant="ghost" onClick={() => change(step === start ? -1 : step - 1)}>
              <ArrowLeft />
              Back
            </Button>
            <span role="status">
              Screen {step - start + 1} of {3 - start}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function Outputs() {
  const [guideOpen, setGuideOpen] = useState(false);
  return (
    <section className="outputs band" id="outputs">
      <div className="wrap">
        <h2>
          One workflow. <span>Two ways to show it.</span>
        </h2>
        <div className="formats">
          <article>
            <div className="print-preview" aria-hidden="true">
              <div>
                <strong>Book a hike at Cedar Ridge</strong>
                <p>1. Open the Cedar Ridge hike</p>
                <img src="/example/media/asset-1.webp" width="1120" height="630" alt="" loading="lazy" />
              </div>
            </div>
            <h3>Step-by-step documents</h3>
            <p>
              Give people a guide they can skim, save and revisit. Open the actual HTML export of our hiking
              example.
            </p>
            <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
              <DialogTrigger render={<Button className="action" />}>
                <FileText />
                Read the guide
              </DialogTrigger>
              <DialogContent className="output-dialog">
                <DialogTitle>Sample document</DialogTitle>
                <iframe
                  title="Book a hike at Cedar Ridge"
                  src="/example/guide.html"
                  onLoad={(event) => {
                    // Escape inside this local HTML export cannot bubble to the outer dialog.
                    event.currentTarget.contentDocument?.addEventListener('keydown', (key) => {
                      if (key.key === 'Escape' && !key.defaultPrevented) setGuideOpen(false);
                    });
                  }}
                />
                <a className="text-link" href="/example/guide.pdf" target="_blank" rel="noopener">
                  View PDF <ArrowRight />
                </a>
              </DialogContent>
            </Dialog>
          </article>
          <article>
            <div className="play-preview">
              <img
                src="/gallery/demo.webp"
                width="1360"
                height="800"
                loading="lazy"
                alt="A guide points to Book a hike in the Ossie demo player."
              />
            </div>
            <h3>Interactive demos</h3>
            <p>
              Let people practice on screenshots. Give them a choice of paths, then guide each click with a prompt.
            </p>
            <Dialog>
              <DialogTrigger render={<Button className="action" />}>
                <CirclePlay />
                Try a branching demo
              </DialogTrigger>
              <DialogContent className="output-dialog">
                <DialogTitle>Book a hike · Sample demo</DialogTitle>
                <DemoSample />
              </DialogContent>
            </Dialog>
          </article>
        </div>
      </div>
    </section>
  );
}

const sharing = [
  {
    title: 'Link',
    Icon: Link2,
    copy: 'Publish a snapshot and send a public link. Set an expiry date or revoke it later. Changes to your draft stay private.',
    image: '/gallery/share.webp',
  },
  {
    title: 'Embed',
    Icon: CodeXml,
    copy: 'Put a guide inside a help center or team wiki. Copy the embed code from Share. Revoking its link also turns off the embed.',
  },
  {
    title: 'Export',
    Icon: Download,
    copy: 'Take a document with you. Download the sample as a PDF, or get the HTML or Markdown files with their images.',
  },
];

function Teams() {
  return (
    <section id="teams" className="band wrap">
      <h2>
        From a shared draft
        <br />
        to a finished guide.
      </h2>
      <div className="team-grid">
        <article className="coedit">
          <div>
            <h3>Edit side by side.</h3>
            <p>
              See who’s editing the draft. Reorder steps and sections, reuse screenshots from the media library
              and revisit earlier versions.
            </p>
          </div>
          <div className="together">
            <img
              src="/gallery/editor.webp"
              width="1360"
              height="800"
              alt="Ossie demo editor with a guide placed on a booking button"
              loading="lazy"
            />
            <span aria-hidden="true">
              <MousePointer2 fill="currentColor" />
              <b>Sam</b>
            </span>
            <span aria-hidden="true">
              <MousePointer2 fill="currentColor" />
              <b>Maya</b>
            </span>
          </div>
        </article>
        <article className="share-guide">
          <h3>Share it your way.</h3>
          <Tabs defaultValue="Link">
            <TabsList aria-label="Sharing options">
              {sharing.map(({ title, Icon }) => (
                <TabsTrigger key={title} value={title}>
                  <Icon />
                  {title}
                </TabsTrigger>
              ))}
            </TabsList>
            {sharing.map(({ title, copy, image }) => (
              <TabsContent value={title} key={title}>
                <p>{copy}</p>
                {image ? (
                  <img
                    src={image}
                    width="940"
                    height="571"
                    loading="lazy"
                    alt="Ossie sharing controls for the guest welcome guide"
                  />
                ) : title === 'Embed' ? (
                  <iframe title="Example embedded guide" src="/example/guide.html" loading="lazy" />
                ) : (
                  <div className="downloads">
                    {[
                      ['PDF', 'guide.pdf'],
                      ['HTML · ZIP', 'html.zip'],
                      ['Markdown · ZIP', 'markdown.zip'],
                    ].map(([label, file]) => (
                      <a href={'/example/' + file} download key={file}>
                        <Download size={18} />
                        {label}
                      </a>
                    ))}
                  </div>
                )}
              </TabsContent>
            ))}
          </Tabs>
        </article>
        <article className="report">
          <div>
            <h3>Did they finish?</h3>
            <p>
              Track views, starts and completions for each link. See how far visits progress to spot steps worth a
              second look.
            </p>
          </div>
          <figure>
            <figcaption>Sample demo · 100 visits started</figcaption>
            {['Open hike', 'Pick a time', 'Confirm', 'Finished'].map((label, i) => {
              const value = [100, 91, 76, 72][i];
              return (
                <div key={label}>
                  <span>{label}</span>
                  <div>
                    <i style={{ width: value + '%' }} />
                  </div>
                  <b>{value}</b>
                </div>
              );
            })}
          </figure>
        </article>
      </div>
    </section>
  );
}

function Agents() {
  const [run, setRun] = useState(false);
  return (
    <section className="agents band" id="agents">
      <div className="wrap split">
        <div>
          <h2>Give your assistant a place to write.</h2>
          <p>
            Connect Codex, Claude, Cursor or another MCP client to find guides, create drafts and edit screenshots
            in Ossie.
          </p>
          <p>You choose the projects, tools and data each connection can access.</p>
          <details>
            <summary>
              How to connect <ChevronDown size={18} />
            </summary>
            <p>
              Open Agent Connections in your account menu. Create a connection, choose access and follow the setup
              instructions for your assistant. Review its permissions before signing in.
            </p>
            <p>If Agent Connections is missing, ask your server administrator to enable MCP.</p>
          </details>
        </div>
        <div className="conversation">
          <strong>
            <Workflow size={20} /> Example agent workflow
          </strong>
          <p>
            Use these three screenshots to write a hiking guide. Mark the booking buttons and save it as a draft.
          </p>
          <div className="attachments">
            {[1, 2, 3].map((n) => (
              <img
                key={n}
                src={'/example/media/asset-' + n + '.webp'}
                alt=""
                width="1120"
                height="630"
                loading="lazy"
              />
            ))}
          </div>
          {run ? (
            <div role="status">
              <b>
                <Check /> Three steps with annotated screenshots
              </b>
              <a className="text-link" href="/example/guide.html" target="_blank" rel="noopener">
                Open example guide <ArrowRight />
              </a>
            </div>
          ) : (
            <Button onClick={() => setRun(true)}>
              Show example result <ArrowRight />
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

const cases = [
  {
    name: 'Onboarding',
    heading: 'Set up a first project',
    intro: 'Give new teammates a path through the workspace before their first handover.',
    image: '/gallery/project.webp',
    steps: ['Open Projects in the sidebar.', 'Choose Create Project.', 'Name the project and save it.'],
  },
  {
    name: 'Support',
    heading: 'Book a guided hike',
    intro: 'Answer a recurring customer question with an illustrated guide.',
    image: '/example/media/asset-2.webp',
    steps: ['Open Cedar Ridge.', 'Reserve the morning hike.', 'Check the meeting point.'],
  },
  {
    name: 'Sales',
    heading: 'Show a prospect around',
    intro: 'Let someone try a booking flow at their own pace, without an account.',
    image: '/gallery/demo.webp',
    steps: ['Choose a path through the demo.', 'Follow each highlighted button.', 'Finish or replay the tour.'],
  },
  {
    name: 'Operations',
    heading: 'Hand over a guest guide',
    intro: 'Keep each handover consistent, even when the team changes.',
    image: '/gallery/share.webp',
    steps: [
      'Publish the approved guide.',
      'Create a public link and set an expiry.',
      'Send the link and review completions.',
    ],
  },
];

function Examples() {
  return (
    <section className="wrap band examples" id="examples">
      <h2>What will you show with Ossie?</h2>
      <Tabs defaultValue={cases[0].name}>
        <TabsList aria-label="Use cases">
          {cases.map((item) => (
            <TabsTrigger value={item.name} key={item.name}>
              {item.name}
            </TabsTrigger>
          ))}
        </TabsList>
        {cases.map((item) => (
          <TabsContent value={item.name} className="split" key={item.name}>
            <div>
              <h3>{item.heading}</h3>
              <p>{item.intro}</p>
              <ol>
                {item.steps.map((step, i) => (
                  <li key={step}>
                    <b>{i + 1}</b>
                    {step}
                  </li>
                ))}
              </ol>
            </div>
            <img src={item.image} loading="lazy" alt={item.heading + ' example'} />
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}

const questions = [
  [
    'Do I need the browser extension?',
    'Only to capture clicks as you work. You can start a document or demo from scratch in Ossie and upload your own screenshots.',
  ],
  [
    'Can I hide private details?',
    'Pause before opening anything sensitive. Screenshots upload during capture. Redaction creates a separate copy with the selected pixels removed. The original stays in your project’s media library.',
  ],
  [
    'Do viewers need an account?',
    'Anyone with an active public link can open the guide without signing in. Only share content intended for public access.',
  ],
  [
    'Will edits change a link I already sent?',
    'Each link opens a specific published version. Publish the revised guide and create a new link when it’s ready. You can revoke the old link.',
  ],
  [
    'Can I keep an offline copy?',
    'Yes. Export documents to PDF, HTML or Markdown. Interactive demos run in the browser.',
  ],
  [
    'Can I host Ossie myself?',
    'Yes. Run the portal and server on your own infrastructure with Bun and PostgreSQL. You manage media storage, backups and updates. The capture extension can connect to your instance.',
  ],
];
function Questions() {
  return (
    <section className="control band" id="control">
      <div className="wrap split">
        <div>
          <Users size={36} />
          <h2>Your team decides who gets access.</h2>
          <p>
            Organize work by project, set member roles and choose a theme for shared guides. Use Ossie online or
            host it on your own infrastructure.
          </p>
        </div>
        <div id="faq">
          <h3>Frequently asked questions</h3>
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>
                {question}
                <ChevronDown size={20} />
              </summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

const Markup = lazy(() => import('./Markup').then((m) => ({ default: m.Markup })));

export function WorkflowSections() {
  return (
    <>
      <Capture>
        <Film walkthrough />
      </Capture>
      <Outputs />
      <Suspense
        fallback={
          <div id="edit" role="status">
            Loading the screenshot editor…
          </div>
        }
      >
        <Markup />
      </Suspense>
      <Teams />
      <Agents />
      <Examples />
      <Questions />
    </>
  );
}
