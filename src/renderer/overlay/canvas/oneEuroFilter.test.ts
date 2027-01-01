import { describe, expect, it } from 'vitest';
import { OneEuroPointFilter } from './oneEuroFilter';

describe('OneEuroPointFilter', () => {
  it('returns the exact initial point on first sample', () => {
    const f = new OneEuroPointFilter();
    expect(f.filter(120, 240, 100)).toEqual({ x: 120, y: 240 });
  });

  it('damps high-frequency micro-jitter at low speeds', () => {
    const f = new OneEuroPointFilter({ minCutoff: 1.5, beta: 0.01 });
    f.filter(100, 100, 0);
    // Oscillate +/- 2px around 100 at 60Hz (16ms steps)
    const outputs: number[] = [];
    for (let i = 1; i <= 12; i++) {
      const jitter = i % 2 === 0 ? 2 : -2;
      outputs.push(f.filter(100 + jitter, 100, i * 16).x);
    }
    const maxDev = Math.max(...outputs.map((v) => Math.abs(v - 100)));
    expect(maxDev).toBeLessThan(1.2);
  });

  it('tracks fast strokes with low lag', () => {
    const f = new OneEuroPointFilter({ minCutoff: 2.2, beta: 0.02 });
    let last = f.filter(0, 0, 0);
    // Fast horizontal sweep: 80px every 8ms
    for (let i = 1; i <= 10; i++) {
      last = f.filter(i * 80, 0, i * 8);
    }
    // At high velocity, output stays close to true x=800
    expect(Math.abs(800 - last.x)).toBeLessThan(18);
  });

  it('resets cleanly between strokes', () => {
    const f = new OneEuroPointFilter();
    f.filter(10, 10, 0);
    f.filter(20, 20, 16);
    f.reset();
    expect(f.filter(500, 600, 1000)).toEqual({ x: 500, y: 600 });
  });
});
