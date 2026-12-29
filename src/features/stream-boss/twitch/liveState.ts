import { Phase } from '../boss/types.js';

const GRACE_MS = 600_000;

/**
 * Follow the stream, ignoring the short cuts
 */
export class LiveState {
  private readonly graceMs: number;
  private readonly onChange: (phase: Phase) => void;
  private phase: Phase = 'offline';
  private timer: NodeJS.Timeout | null = null;

  constructor({ graceMs = GRACE_MS, onChange }: { graceMs?: number; onChange: (phase: Phase) => void }) {
    this.graceMs = graceMs;
    this.onChange = onChange;
  }

  public offline(): void {
    if (this.phase === 'live' && !this.timer) {
      this.timer = setTimeout(() => {
        this.timer = null;
        this.change('offline');
      }, this.graceMs);
    }
  }

  public online(): void {
    this.stop();
    this.change('live');
  }

  public stop(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private change(phase: Phase): void {
    if (phase !== this.phase) {
      this.phase = phase;
      this.onChange(phase);
    }
  }
}
