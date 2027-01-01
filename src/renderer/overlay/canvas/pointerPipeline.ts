export interface PointerSample {
  x: number;
  y: number;
  p: number;
  t: number;
  shift: boolean;
  alt: boolean;
  pointerType: string;
  hasRealPressure: boolean;
  tiltX: number;
  tiltY: number;
}

export type PointerPhase = 'down' | 'move' | 'up';

export interface PipelineHandlers {
  onDown(sample: PointerSample, e: PointerEvent): void;
  onMove(samples: PointerSample[], predicted: PointerSample[], e: PointerEvent): void;
  onUp(sample: PointerSample, e: PointerEvent): void;
  onRadialOpen?(at: { x: number; y: number }): void;
}

// High-frequency, low-latency pointer pipeline:
// - Uses `pointerrawupdate` where available (falls back to `pointermove`)
// - Collects sub-frame `getCoalescedEvents()` + `getPredictedEvents()`
// - Flushes synchronously on raw updates or on rAF so live ink stays glued
//   to 120Hz/240Hz styluses and mice without dropping points.
export function attachPointerPipeline(target: HTMLElement, handlers: PipelineHandlers): () => void {
  let drawing = false;
  let activePointerId: number | null = null;
  let buffer: PointerSample[] = [];
  let predictedBuf: PointerSample[] = [];
  let rafId: number | null = null;
  let lastMoveEvent: PointerEvent | null = null;

  const toSample = (e: PointerEvent): PointerSample => {
    const isPen = e.pointerType === 'pen';
    const hasRealPressure = isPen && e.pressure > 0 && e.pressure !== 0.5;
    return {
      x: e.clientX,
      y: e.clientY,
      p: e.pressure > 0 ? e.pressure : 0.5,
      t: e.timeStamp || performance.now(),
      shift: e.shiftKey,
      alt: e.altKey,
      pointerType: e.pointerType || 'mouse',
      hasRealPressure,
      tiltX: e.tiltX ?? 0,
      tiltY: e.tiltY ?? 0,
    };
  };

  const flush = () => {
    rafId = null;
    if (!drawing || buffer.length === 0 || !lastMoveEvent) return;
    const samples = buffer;
    const predicted = predictedBuf;
    buffer = [];
    predictedBuf = [];
    handlers.onMove(samples, predicted, lastMoveEvent);
  };

  const schedule = () => {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(flush);
  };

  const onDown = (e: PointerEvent) => {
    // Right-click opens the on-cursor Radial Quick Wheel when in draw mode.
    if (e.button === 2) {
      e.preventDefault();
      handlers.onRadialOpen?.({ x: e.clientX, y: e.clientY });
      return;
    }
    if (e.button !== 0) return;
    drawing = true;
    activePointerId = e.pointerId;
    buffer = [];
    predictedBuf = [];
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    handlers.onDown(toSample(e), e);
  };

  const ingestMove = (e: PointerEvent) => {
    if (!drawing || (activePointerId !== null && e.pointerId !== activePointerId)) return;
    lastMoveEvent = e;
    const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    if (coalesced.length > 0) {
      for (const ce of coalesced) buffer.push(toSample(ce));
    } else {
      buffer.push(toSample(e));
    }
    if (typeof e.getPredictedEvents === 'function') {
      const pred = e.getPredictedEvents();
      predictedBuf = pred.slice(0, 2).map(toSample);
    } else {
      predictedBuf = [];
    }
    schedule();
  };

  const onUp = (e: PointerEvent) => {
    if (!drawing || (activePointerId !== null && e.pointerId !== activePointerId)) return;
    drawing = false;
    activePointerId = null;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    try {
      target.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (buffer.length > 0 && lastMoveEvent) {
      const samples = buffer;
      buffer = [];
      predictedBuf = [];
      handlers.onMove(samples, [], lastMoveEvent);
    }
    handlers.onUp(toSample(e), e);
  };

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  // Prefer pointerrawupdate when supported by Chromium for lower input latency.
  const supportsRaw = 'onpointerrawupdate' in window;
  const moveEventName = supportsRaw ? 'pointerrawupdate' : 'pointermove';

  target.addEventListener('pointerdown', onDown);
  target.addEventListener(moveEventName, ingestMove as EventListener);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onUp);
  target.addEventListener('contextmenu', onContextMenu);

  return () => {
    target.removeEventListener('pointerdown', onDown);
    target.removeEventListener(moveEventName, ingestMove as EventListener);
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointercancel', onUp);
    target.removeEventListener('contextmenu', onContextMenu);
    if (rafId !== null) cancelAnimationFrame(rafId);
  };
}
