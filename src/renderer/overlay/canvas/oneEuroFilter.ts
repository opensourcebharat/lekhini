// 1€ (One-Euro) adaptive low-pass filter for pointer input.
// Smooths micro-jitter at low speeds (handwriting / precision) while
// dropping latency to near-zero during fast strokes.
// Reference: Géry Casiez, Nicolas Roussel, Daniel Vogel (CHI 2012).

class LowPassFilter {
  private y = 0;
  private initialized = false;

  reset(): void {
    this.initialized = false;
  }

  filter(value: number, alpha: number): number {
    if (!this.initialized) {
      this.y = value;
      this.initialized = true;
      return value;
    }
    const next = alpha * value + (1 - alpha) * this.y;
    this.y = next;
    return next;
  }

  last(): number {
    return this.y;
  }

  isInitialized(): boolean {
    return this.initialized;
  }
}

function alphaFor(cutoffHz: number, dtSec: number): number {
  const tau = 1 / (2 * Math.PI * Math.max(cutoffHz, 0.0001));
  return 1 / (1 + tau / Math.max(dtSec, 0.0001));
}

export interface OneEuroOptions {
  minCutoff?: number;
  beta?: number;
  dCutoff?: number;
}

export class OneEuroPointFilter {
  private xFilter = new LowPassFilter();
  private yFilter = new LowPassFilter();
  private dxFilter = new LowPassFilter();
  private dyFilter = new LowPassFilter();
  private lastTimeMs: number | null = null;
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;

  constructor(opts: OneEuroOptions = {}) {
    this.minCutoff = opts.minCutoff ?? 2.2;
    this.beta = opts.beta ?? 0.012;
    this.dCutoff = opts.dCutoff ?? 1.0;
  }

  reset(): void {
    this.xFilter.reset();
    this.yFilter.reset();
    this.dxFilter.reset();
    this.dyFilter.reset();
    this.lastTimeMs = null;
  }

  filter(x: number, y: number, timeMs: number): { x: number; y: number } {
    if (this.lastTimeMs === null || !this.xFilter.isInitialized()) {
      this.lastTimeMs = timeMs;
      return {
        x: this.xFilter.filter(x, 1),
        y: this.yFilter.filter(y, 1),
      };
    }

    // Clamp dt to [1ms, 100ms] so duplicate coalesced timestamps or tab pauses stay stable.
    const dtMs = Math.max(1, Math.min(100, timeMs - this.lastTimeMs));
    const dtSec = dtMs / 1000;
    this.lastTimeMs = timeMs;

    const rawDx = (x - this.xFilter.last()) / dtSec;
    const rawDy = (y - this.yFilter.last()) / dtSec;

    const dAlpha = alphaFor(this.dCutoff, dtSec);
    const edx = this.dxFilter.filter(rawDx, dAlpha);
    const edy = this.dyFilter.filter(rawDy, dAlpha);

    const speed = Math.hypot(edx, edy);
    const cutoff = this.minCutoff + this.beta * speed;
    const alpha = alphaFor(cutoff, dtSec);

    return {
      x: this.xFilter.filter(x, alpha),
      y: this.yFilter.filter(y, alpha),
    };
  }
}
