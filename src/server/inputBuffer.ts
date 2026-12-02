import type { PlayerInput } from '../shared/types.js';

const NEUTRAL: PlayerInput = { seq: 0, throttle: 0, brake: 0, steer: 0, drift: false };

/** One command represents one 60 Hz step, independent of client render frequency. */
export class InputBuffer {
  private queue: PlayerInput[] = [];
  private last = { ...NEUTRAL };
  private highestSeq = 0;
  private receivedAt = -Infinity;
  static readonly MAX_QUEUE = 12;
  static readonly TIMEOUT_MS = 250;

  public push(payload: unknown, nowMs: number): void {
    const batch = Array.isArray(payload) ? payload : [payload];
    if (batch.length > InputBuffer.MAX_QUEUE) return;
    for (const value of batch) {
      if (!value || typeof value !== 'object') continue;
      const input = value as PlayerInput;
      if (!Number.isSafeInteger(input.seq) || input.seq <= this.highestSeq ||
          !Number.isFinite(input.throttle) || !Number.isFinite(input.brake) ||
          !Number.isFinite(input.steer) || typeof input.drift !== 'boolean') continue;
      this.highestSeq = input.seq;
      this.receivedAt = nowMs;
      this.queue.push({
        seq: input.seq,
        throttle: Math.max(0, Math.min(1, input.throttle)),
        brake: Math.max(0, Math.min(1, input.brake)),
        steer: Math.max(-1, Math.min(1, input.steer)),
        drift: input.drift,
      });
      // Bound latency and memory; a flooding client cannot earn extra simulation steps.
      if (this.queue.length > InputBuffer.MAX_QUEUE) this.queue.shift();
    }
  }

  public consume(nowMs: number): PlayerInput {
    if (nowMs - this.receivedAt > InputBuffer.TIMEOUT_MS) {
      this.queue.length = 0;
      this.last = { ...NEUTRAL, seq: this.highestSeq };
    } else {
      this.last = this.queue.shift() ?? this.last;
    }
    return this.last;
  }
}
