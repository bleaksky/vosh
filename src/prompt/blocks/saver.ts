// Saves the script as you change it. One save runs at a time, and of
// the changes that come meanwhile only the last one saves.

export class Saver {
  private next: string | null = null;
  private busy = false;

  constructor(private readonly write: (text: string) => Promise<void>) {}

  /** No save runs or waits. */
  get idle(): boolean {
    return !this.busy;
  }

  put(text: string): void {
    this.next = text;
    if (!this.busy) void this.run();
  }

  /** Forget a save that waits, such as one for a profile you left. */
  drop(): void {
    this.next = null;
  }

  private async run(): Promise<void> {
    this.busy = true;
    while (this.next !== null) {
      const text = this.next;
      this.next = null;
      await this.write(text);
    }
    this.busy = false;
  }
}
