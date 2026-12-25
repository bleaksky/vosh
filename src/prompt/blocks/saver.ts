// Saves the prompt as you change it. One save runs at a time, and of the
// changes that come meanwhile only the last one saves.

export class Saver<T> {
  private next: { value: T } | null = null;
  private busy = false;

  constructor(private readonly write: (value: T) => Promise<void>) {}

  /** No save runs or waits. */
  get idle(): boolean {
    return !this.busy;
  }

  put(value: T): void {
    this.next = { value };
    if (!this.busy) void this.run();
  }

  /** Forget a save that waits, such as one for a profile you left. */
  drop(): void {
    this.next = null;
  }

  private async run(): Promise<void> {
    this.busy = true;
    while (this.next !== null) {
      const { value } = this.next;
      this.next = null;
      await this.write(value);
    }
    this.busy = false;
  }
}
