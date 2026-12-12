/** Ephemeral progress survives closing the popup, but never persists capture text to disk. */
export class CaptureProgress {
  private owner = "";
  private since: number | null = null;
  private elapsed = 0;
  private latest: { sequence: number; instruction: string }[] = [];

  start(owner: string) {
    if (owner !== this.owner) this.clear();
    this.owner = owner;
    this.since = performance.now();
  }
  pause() {
    if (this.since !== null) this.elapsed += performance.now() - this.since;
    this.since = null;
  }
  clear() {
    this.owner = "";
    this.latest = [];
    this.since = null;
    this.elapsed = 0;
  }
  confirm(owner: string, sequence: number, instruction: string) {
    if (owner !== this.owner) return;
    this.latest = [{ sequence, instruction }, ...this.latest].slice(0, 3);
  }
  snapshot(owner: string) {
    if (owner !== this.owner) return;
    return {
      elapsedMs: this.elapsed + (this.since === null ? 0 : performance.now() - this.since),
      latest: this.latest.map(item => ({ ...item })),
    };
  }
}
