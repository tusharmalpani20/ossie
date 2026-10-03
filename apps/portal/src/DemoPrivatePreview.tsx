import { useEffect, useRef, useState } from "react";
import { resolveDemoGuideDestination, type DemoDraft } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { DemoScreenStage } from "./DemoScreenStage";
import type { ContentReceipt } from "./content-types";
import type { DemoPreviewSnapshotState } from "./demo-preview-snapshot";
import { beginDemoPlayback, transitionDemoPlayback, type DemoPlaybackAction } from "./demo-playback";
import "./demo-private-preview.css";

export function DemoPrivatePreview({ state, verified, outdated, onClose, onReload, onFailure }: {
  state: DemoPreviewSnapshotState; verified: boolean; outdated: boolean;
  onClose: () => void; onReload: () => void; onFailure: (reason: unknown) => Promise<boolean>;
}) {
  return <section className="demo-private-preview" aria-label="Private Demo Draft preview">
    <header className="demo-preview-header">
      <div><strong>Saved Draft preview</strong><p>Private to Project editors · No public analytics</p></div>
      <Button variant="neutral" aria-label="Back to editor" onClick={onClose}><span className="demo-preview-return-full">Back to editor</span><span className="demo-preview-return-compact" aria-hidden="true">Editor</span></Button>
    </header>
    <p className="content-note demo-preview-boundary-note">This tests a saved Working Draft. Changes here do not publish or change existing shared content.</p>
    {state.status !== "ready" ? <div className="collection-state" aria-busy={state.status === "loading"}>
      {state.status === "loading" || state.status === "idle" ? <><h1>Preparing Draft preview</h1><p role="status">{state.status === "loading" ? "Loading the saved Draft…" : "Waiting for the editor to confirm its connection and saved changes…"}</p></>
        : <><EmptyStateIllustration kind="offline" /><h1>Preview is unavailable</h1><p role="alert">{"message" in state ? state.message : "The saved Draft could not be confirmed."}</p>
          {state.status !== "stale" && <Button disabled={!verified} onClick={onReload}>Retry Preview</Button>}
          {state.status === "stale" && <p>Return to the editor and reopen the current Draft.</p>}</>}
    </div> : <>
      {!verified && <p className="form-error" role="status">Connection or saved state is unconfirmed. Playback is paused; return to the editor to reconnect and check.</p>}
      {outdated && <div className="content-note" role="status"><p>The saved Draft has changed. This Preview keeps its loaded snapshot.</p><Button variant="neutral" disabled={!verified} onClick={onReload}>Reload saved Preview</Button></div>}
      <Playback key={`${state.receipt.content.generation}:${state.receipt.content.revision}`} receipt={state.receipt} verified={verified} onClose={onClose} onFailure={onFailure} />
    </>}
  </section>;
}

function Playback({ receipt, verified, onClose, onFailure }: {
  receipt: ContentReceipt; verified: boolean; onClose: () => void; onFailure: (reason: unknown) => Promise<boolean>;
}) {
  const draft = receipt.draft as DemoDraft;
  const [result, setResult] = useState(() => beginDemoPlayback(draft));
  const [selectedGuide, setSelectedGuide] = useState<string | null>(null);
  const [loadedScreen, setLoadedScreen] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const sequence = draft.chapters.flatMap(chapter => chapter.screens.map(screen => ({ chapter, screen })));
  const current = sequence.find(item => item.screen.id === result.state.screenId);
  const index = sequence.findIndex(item => item.screen.id === result.state.screenId);
  const guide = current?.screen.overlays.find(item => item.id === selectedGuide) ?? current?.screen.overlays[0];
  const destination = guide ? resolveDemoGuideDestination(draft, guide.id) : null;
  const ready = verified && loadedScreen === current?.screen.id;
  useEffect(() => {
    setSelectedGuide(null);
    setLoadedScreen(null);
    heading.current?.focus();
  }, [result.state.screenId, result.state.complete]);
  function act(action: DemoPlaybackAction) {
    if (!verified) return;
    const next = transitionDemoPlayback(draft, result.state, action);
    // An outbound destination is always an explicit link; hotspot clicks never launch a window.
    setResult(next.externalUrl ? { state: next.state, error: "Use the external link below to open this destination in a new tab." } : next);
  }
  return <>
    <div className="demo-preview-title"><div><h1 ref={heading} tabIndex={-1}>{draft.title}</h1><p>{draft.summary}</p></div>
      <span>{result.state.complete ? "Finish reached · Draft" : `Screen ${index >= 0 ? index + 1 : 0} of ${sequence.length} · Draft`}</span></div>
    {result.error && <p className="form-error" role="alert">{result.error}</p>}
    {result.state.complete ? <div className="demo-preview-complete workspace-card">
      <h2>You reached Finish</h2><p>This private journey reached an explicit Finish action. Branches may skip Screens; this does not mean every Screen was visited.</p>
      <p>{new Set(result.state.visited).size} of {sequence.length} Screens along the current path.</p>
      <div className="demo-preview-actions"><Button disabled={!verified} onClick={() => act({ type: "restart" })}>Restart Demo</Button><Button variant="neutral" onClick={onClose}>Back to editor</Button></div>
    </div> : current ? <>
      <h2 className="demo-preview-screen-title">{current.screen.title}</h2>
      <DemoScreenStage projectId={receipt.content.projectId} screen={current.screen} resetKey={`preview:${receipt.content.generation}:${receipt.content.revision}`}
        selectedGuideId={guide?.id} positionDisabled={!ready} onFailure={onFailure}
        onReady={(id, loaded) => setLoadedScreen(loaded ? id : null)}
        playback={{ onSelect: setSelectedGuide, onActivate: id => { setSelectedGuide(id); if (ready) act({ type: "guide", guideId: id }); } }} />
      <div className={`demo-preview-instruction workspace-card${loadedScreen !== current.screen.id ? " demo-preview-media-unready" : ""}`}>
        {guide ? <><div className="demo-preview-instruction-copy"><h3>{guide.title}</h3>{guide.body && <p>{guide.body}</p>}</div>
          {destination?.status === "external" ? <><p>External destination · Opens a new tab</p><a className="demo-preview-outbound" href={ready ? destination.url! : undefined} aria-disabled={!ready} target="_blank" rel="noopener noreferrer">{destination.url}</a></>
            : <Button disabled={!ready || destination?.status === "broken"} onClick={() => act({ type: "guide", guideId: guide.id })}>{destination?.status === "finish" ? "Finish Demo" : `Follow Guide: ${guide.accessibleText}`}</Button>}
          {destination?.status === "broken" && <p className="form-error" role="alert">This Guide destination is unavailable ({destination.issue}). Return to the editor to repair it.</p>}
          {current.screen.overlays.length > 1 && <><label htmlFor="demo-preview-guide">Instruction</label><Select items={current.screen.overlays.map((item, i) => ({ value: item.id, label: `${i + 1}. ${item.title}` }))} value={guide.id} onValueChange={setSelectedGuide}><SelectTrigger id="demo-preview-guide"><SelectValue /></SelectTrigger><SelectContent>{current.screen.overlays.map((item, i) => <SelectItem key={item.id} value={item.id}>{i + 1}. {item.title}</SelectItem>)}</SelectContent></Select></>}
        </> : <p>This Screen has no Guides. Use Skip to inspect the next Screen; add a Guide in the editor to define its action.</p>}
      </div>
    </> : <div className="collection-state"><EmptyStateIllustration kind="demos" /><h2>No starting Screen</h2><p>Add a Screen to the first Chapter to start this Demo.</p></div>}
    <div className="demo-preview-navigation">
      <div className="demo-preview-actions"><Button variant="neutral" disabled={!verified || (!result.state.complete && result.state.visited.length < 2)} onClick={() => act({ type: "previous" })}>Previous</Button>
        {!result.state.complete && <Button variant="neutral" disabled={!verified || index < 0 || index >= sequence.length - 1} onClick={() => act({ type: "skip" })}>Skip Screen</Button>}</div>
      {!result.state.complete && index === sequence.length - 1 && index >= 0 && <p>The last Screen needs an explicit Finish Guide to complete the Demo.</p>}
      <label htmlFor="demo-preview-chapter">Chapter navigation</label><Select items={draft.chapters.map(chapter => ({ value: chapter.id, label: `${chapter.title}${chapter.screens.length ? "" : " · Empty"}` }))} disabled={!verified || result.state.complete} value={current?.chapter.id ?? null} onValueChange={value => { if (value) act({ type: "chapter", chapterId: value }); }}>
        <SelectTrigger id="demo-preview-chapter"><SelectValue placeholder="Choose a Chapter" /></SelectTrigger><SelectContent>{draft.chapters.map(chapter => <SelectItem key={chapter.id} value={chapter.id}>{chapter.title}{chapter.screens.length ? "" : " · Empty"}</SelectItem>)}</SelectContent>
      </Select><p>Skip and Chapter navigation browse Screens; they do not repair or validate Guide destinations.</p>
    </div>
  </>;
}
