/** Staged annotation history is private to its workbench and ends on confirmation. */
export class AnnotationHistory<T> {
  private past: T[] = [];
  private future: T[] = [];
  private started: T | undefined;
  private active = false;
  constructor(public value: T) {
    this.value = structuredClone(value);
  }
  private changed() {
    return (
      this.active && JSON.stringify(this.started) !== JSON.stringify(this.value)
    );
  }
  get undoCount() {
    return Math.min(100, this.past.length + (this.changed() ? 1 : 0));
  }
  get redoCount() {
    return this.future.length;
  }
  begin() {
    if (!this.active) {
      this.started = structuredClone(this.value);
      this.active = true;
    }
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
    this.started = undefined;
    this.active = false;
  }
  cancel() {
    if (this.active) this.value = this.started!;
    this.started = undefined;
    this.active = false;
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
