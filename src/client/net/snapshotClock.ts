/** Maps a local monotonic clock onto server timestamps without requiring clock sync. */
export class SnapshotClock {
  private offsets: number[] = [];
  private previousArrival = 0;
  private previousServerTime = 0;
  private jitter = 0;
  private lastRenderTime = -Infinity;

  public reset(): void {
    this.offsets = [];
    this.previousArrival = 0;
    this.previousServerTime = 0;
    this.jitter = 0;
    this.lastRenderTime = -Infinity;
  }

  public record(serverTime: number, receivedAt: number): boolean {
    if (!Number.isFinite(serverTime) || (this.offsets.length > 0 && serverTime <= this.previousServerTime)) return false;
    if (this.offsets.length > 0) {
      const variation = Math.abs((receivedAt - this.previousArrival) - (serverTime - this.previousServerTime));
      this.jitter += (variation - this.jitter) * 0.12;
    }
    this.offsets.push(receivedAt - serverTime);
    if (this.offsets.length > 60) this.offsets.shift();
    this.previousArrival = receivedAt;
    this.previousServerTime = serverTime;
    return true;
  }

  public renderTime(nowMs: number): number {
    if (!this.offsets.length) return 0;
    // The least delayed recent packet estimates the clock offset; arrivals add jitter.
    const offset = Math.min(...this.offsets);
    const delay = Math.min(160, 82 + this.jitter * 2);
    this.lastRenderTime = Math.max(this.lastRenderTime, nowMs - offset - delay);
    return this.lastRenderTime;
  }
}
