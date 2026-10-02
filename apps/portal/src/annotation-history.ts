/** Staged annotation history is private to this workbench and ends on Save. */
export class AnnotationHistory<T> {
  private past: T[] = [];
  private future: T[] = [];
  private started: T | null = null;
  constructor(public value: T) {
    this.value = structuredClone(value);
  }
  private changed() {
    return (
      this.started !== null &&
      JSON.stringify(this.started) !== JSON.stringify(this.value)
    );
  }
  get undoCount() {
    return Math.min(100, this.past.length + (this.changed() ? 1 : 0));
  }
  get redoCount() {
    return this.future.length;
  }
  begin() {
    if (this.started === null) this.started = structuredClone(this.value);
  }
  change(value: T) {
    this.begin();
    this.value = structuredClone(value);
  }
  commit() {
    if (this.changed()) {
      this.past.push(this.started!);
      this.past = this.past.slice(-100);
      this.future = [];
    }
    this.started = null;
  }
  cancel() {
    if (this.started !== null) this.value = this.started;
    this.started = null;
  }
  undo() {
    this.commit();
    const value = this.past.pop();
    if (value !== undefined) {
      this.future.push(structuredClone(this.value));
      this.value = value;
    }
  }
  redo() {
    this.commit();
    const value = this.future.pop();
    if (value !== undefined) {
      this.past.push(structuredClone(this.value));
      this.value = value;
    }
  }
}
