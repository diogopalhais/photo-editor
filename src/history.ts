const LIMIT = 100;

/** The steps of an edit, for undo and redo. `key` gives a text that is the same only for equal states. */
export class History<T> {
  private steps: T[] = [];
  private at = -1;
  private readonly key: (state: T) => string;

  constructor(key: (state: T) => string) {
    this.key = key;
  }

  /** Forgets everything and starts from this state. */
  start(state: T): void {
    this.steps = [state];
    this.at = 0;
  }

  /** Adds a step, and removes the steps that were undone. An equal state adds nothing. */
  add(state: T): void {
    const now = this.steps[this.at];
    if (now !== undefined && this.key(now) === this.key(state)) return;
    this.steps = [...this.steps.slice(0, this.at + 1), state].slice(-LIMIT);
    this.at = this.steps.length - 1;
  }

  /** Moves one step: -1 = undo, 1 = redo. Returns the state to show, or null at the end. */
  move(by: -1 | 1): T | null {
    if (!this.can(by)) return null;
    this.at += by;
    return this.steps[this.at]!;
  }

  can(by: -1 | 1): boolean {
    return this.at + by >= 0 && this.at + by < this.steps.length;
  }
}
