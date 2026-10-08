import { useEffect, useRef, useState } from "react";
import { validateDemoGuideDestination, type DemoDraft, type DemoGuide, type DemoGuideDestination } from "@ossie/shared";
import type { StructureView } from "./draft-structure-controller";
import { describeDemoGuideDestination } from "./demo-guide-destination-description";

type Review = { draft: DemoDraft; before: DemoGuideDestination; revision: number };
type Proposal = { type: DemoGuideDestination["type"]; target: string };
const proposalFor = (destination: DemoGuideDestination): Proposal => ({ type: destination.type,
  target: destination.type === "screen" ? destination.screenId : destination.type === "chapter" ? destination.chapterId : destination.type === "url" ? destination.url : "" });
const reviewKey = (draft: DemoDraft, guide: DemoGuide) => JSON.stringify({ destination: guide.destination,
  chapters: draft.chapters.map(chapter => ({ id: chapter.id, title: chapter.title,
    screens: chapter.screens.map(screen => ({ id: screen.id, title: screen.title })) })) });
function destinationFor(proposal: Proposal): DemoGuideDestination {
  return validateDemoGuideDestination(proposal.type === "screen" ? { type: proposal.type, screenId: proposal.target }
    : proposal.type === "chapter" ? { type: proposal.type, chapterId: proposal.target }
    : proposal.type === "url" ? { type: proposal.type, url: proposal.target } : { type: proposal.type });
}

/** Local proposals remain separate from the confirmed, currently resolved destination. */
export function useDemoGuideDestination({ draft, guide, state, connected, disabled, onReview, onApply, onCheck, onDismiss, onDirty }: {
  draft: DemoDraft; guide: DemoGuide; state: StructureView; connected: boolean; disabled: boolean;
  onReview: (guideId: string) => Promise<Review>;
  onApply: (guideId: string, before: DemoGuideDestination, after: DemoGuideDestination, revision: number) => Promise<unknown>;
  onCheck: () => void; onDismiss: () => void; onDirty: (dirty: boolean) => void;
}) {
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [working, setWorking] = useState(false);
  const alive = useRef(true), busy = useRef(false), target = useRef<HTMLInputElement>(null);
  const targetSelect = useRef<HTMLButtonElement>(null);
  const latest = useRef({ draft, guide, proposal }); latest.current = { draft, guide, proposal };
  const currentKey = reviewKey(draft, guide), stale = !!proposal && (key !== currentKey || state.conflict);
  const locked = working || state.pending || state.unknown;
  const value = proposal ?? proposalFor(guide.destination), saved = describeDemoGuideDestination(draft, guide.id);
  let destination: DemoGuideDestination | null = null;
  try { destination = destinationFor(value); } catch { /* Incomplete local fields are retained. */ }
  const proposed = destination ? describeDemoGuideDestination(draft, guide.id, destination) : null;
  const targetBroken = value.type === "screen" || value.type === "chapter" ? !!proposed?.error : false;
  const unchanged = !!destination && JSON.stringify(destination) === JSON.stringify(guide.destination);
  useEffect(() => { onDirty(!!proposal || locked); }, [proposal, locked, onDirty]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; onDirty(false); }; }, [onDirty]);
  // A reviewed revision cannot authorize Apply across a connection loss.
  useEffect(() => { if (!connected) setReview(null); }, [connected]);

  async function prepare(refresh: boolean) {
    if (busy.current || disabled || state.pending || state.unknown || !connected) return;
    busy.current = true; setWorking(true); setError("");
    const captured = latest.current, originalKey = reviewKey(captured.draft, captured.guide);
    try {
      const result = await onReview(captured.guide.id);
      if (!alive.current) return;
      const currentGuide = result.draft.chapters.flatMap(c => c.screens.flatMap(s => s.overlays)).find((g): g is DemoGuide => g.type === "guide" && g.id === captured.guide.id);
      if (!currentGuide) throw Error("The Guide is no longer available.");
      const nextKey = reviewKey(result.draft, currentGuide);
      if (!refresh && originalKey !== nextKey) { setError("The destination or its targets changed. Review the current destination."); return; }
      setReview(result); setKey(nextKey); onDismiss();
    } catch (reason) {
      if (alive.current) setError(reason instanceof Error ? reason.message : "The destination could not be reviewed.");
    } finally { busy.current = false; if (alive.current) setWorking(false); }
  }
  function edit(next: Proposal) {
    if (disabled || locked) return;
    if (!proposal) { setKey(currentKey); setReview(null); if (connected) void prepare(false); }
    setProposal(next); setInvalid(false); setError("");
  }
  async function apply() {
    if (!proposal || !review || stale || disabled || locked || !connected || unchanged) return;
    let after: DemoGuideDestination;
    try { after = destinationFor(proposal); if (targetBroken) throw new Error(); }
    catch { setInvalid(true); setError(value.type === "url" ? "Use an absolute HTTPS URL, or HTTP on localhost for testing, without credentials."
      : "Choose an available target with a Screen.");
      if (value.type === "url") target.current?.focus(); else targetSelect.current?.focus(); return; }
    busy.current = true; setWorking(true); setError("");
    try {
      await onApply(guide.id, review.before, after, review.revision);
      if (alive.current) { setProposal(null); setReview(null); setKey(""); setInvalid(false); }
    } catch (reason) {
      if (alive.current) setError(reason instanceof Error ? reason.message : "The destination could not be applied.");
    } finally { busy.current = false; if (alive.current) setWorking(false); }
  }
  function cancel() { if (locked) return; setProposal(null); setReview(null); setKey(""); setError(""); setInvalid(false); onDismiss(); }
  return { draft, guide, state, connected, disabled, onCheck, target, targetSelect,
    value, saved, proposal, review, stale, locked, proposed, targetBroken, unchanged,
    error, invalid, prepare, edit, apply, cancel };
}
