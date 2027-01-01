import type { Tool } from './types';

// Ephemeral presentation laser pointer: emits points straight to HudLayer's
// fading glow trail without polluting the undo history or CommittedLayer.
export const laser: Tool = {
  id: 'laser',
  onDown(sample, ctx) {
    ctx.pushLaser(sample.x, sample.y, ctx.settings.color || '#ef4444');
  },
  onMove(samples, ctx) {
    const color = ctx.settings.color || '#ef4444';
    for (const s of samples) {
      ctx.pushLaser(s.x, s.y, color);
    }
  },
  onUp(sample, ctx) {
    ctx.pushLaser(sample.x, sample.y, ctx.settings.color || '#ef4444');
  },
};
