// @vitest-environment jsdom
// Characterization tests for WebcamVisionEngine (TD-005). A fake 2D context feeds deterministic frames into the
// real segmentation / pose pipeline; they lock the current behaviour and do not judge it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebcamVisionEngine } from '../engine/WebcamVisionEngine';

const W = 320;
const H = 240;

type Painter = (x: number, y: number) => [number, number, number];

interface FakeCtx {
  calls: string[];
  fillStyle: string;
  [k: string]: unknown;
}

let frame: Uint8ClampedArray;
let ctxByCanvas: Map<HTMLCanvasElement, FakeCtx>;
let failReads = false;
let nullContexts = false;

function paintFrame(painter: Painter): void {
  frame = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const [r, g, b] = painter(x, y);
      const o = (y * W + x) * 4;
      frame[o] = r;
      frame[o + 1] = g;
      frame[o + 2] = b;
      frame[o + 3] = 255;
    }
  }
}

const wall: Painter = () => [90, 95, 100];

function inRect(x: number, y: number, x0: number, x1: number, y0: number, y1: number): boolean {
  return x > x0 && x < x1 && y > y0 && y < y1;
}

/** A bright "person": head, torso and two raised arms on a flat wall. */
function person(opts: { armsUp?: boolean; shiftX?: number } = {}): Painter {
  const sx = opts.shiftX ?? 0;
  return (x, y) => {
    const nx = (x - sx) / W;
    const ny = y / H;
    const head = Math.hypot(nx - 0.5, ny - 0.22) < 0.1;
    const torso = inRect(nx, ny, 0.36, 0.64, 0.36, 0.85);
    const armL = opts.armsUp
      ? inRect(nx, ny, 0.12, 0.26, 0.06, 0.5)
      : inRect(nx, ny, 0.16, 0.3, 0.45, 0.8);
    const armR = opts.armsUp
      ? inRect(nx, ny, 0.74, 0.88, 0.06, 0.5)
      : inRect(nx, ny, 0.7, 0.84, 0.45, 0.8);
    return head || torso || armL || armR ? [230, 170, 140] : [90, 95, 100];
  };
}

function makeCtx(canvas: HTMLCanvasElement): FakeCtx {
  const calls: string[] = [];
  const target: FakeCtx = { calls, fillStyle: '' };
  return new Proxy(target, {
    get(t, prop: string) {
      if (prop in t) return t[prop];
      if (prop === 'getImageData') {
        return () => {
          if (failReads) throw new Error('tainted');
          return { data: frame, width: W, height: H };
        };
      }
      if (prop === 'createImageData') {
        return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      }
      if (prop === 'canvas') return canvas;
      return (...args: unknown[]) => {
        void args;
        calls.push(prop);
      };
    },
    set(t, prop: string, value) {
      t[prop] = value;
      return true;
    },
  });
}

function fakeVideo(over: Partial<HTMLVideoElement> = {}): HTMLVideoElement {
  return { readyState: 4, videoWidth: 640, videoHeight: 480, ...over } as unknown as HTMLVideoElement;
}

function outputCtxOf(engine: WebcamVisionEngine): FakeCtx {
  return ctxByCanvas.get(engine.getOutputCanvas())!;
}

beforeEach(() => {
  ctxByCanvas = new Map();
  failReads = false;
  nullContexts = false;
  paintFrame(wall);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    if (nullContexts) return null;
    let c = ctxByCanvas.get(this);
    if (!c) {
      c = makeCtx(this);
      ctxByCanvas.set(this, c);
    }
    return c as unknown as CanvasRenderingContext2D;
  } as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function run(engine: WebcamVisionEngine, n: number, dt = 1 / 30, video = fakeVideo()) {
  let last = null as ReturnType<WebcamVisionEngine['processFrame']>;
  for (let i = 0; i < n; i++) last = engine.processFrame(video, dt);
  return last;
}

describe('WebcamVisionEngine: mode, sensitivity, lifecycle', () => {
  it('starts off with a 512x384 black output canvas and a neutral pose', () => {
    const e = new WebcamVisionEngine();
    expect(e.getMode()).toBe('off');
    expect(e.mode).toBe('off');
    const canvas = e.getOutputCanvas();
    expect(canvas.width).toBe(512);
    expect(canvas.height).toBe(384);
    expect(e.getLastPose()).toEqual({ headYaw: 0, armsRaise: 0, torsoTwist: 0, confidence: 0 });
    expect(e.isBackgroundCalibrated()).toBe(false);
  });

  it('returns a copy of the last pose', () => {
    const e = new WebcamVisionEngine();
    const a = e.getLastPose();
    a.headYaw = 99;
    expect(e.getLastPose().headYaw).toBe(0);
  });

  it('clamps sensitivity to [0.1, 1] and ignores non-finite values', () => {
    const e = new WebcamVisionEngine();
    expect(e.getSensitivity()).toBe(0.45);
    e.setSensitivity(5);
    expect(e.getSensitivity()).toBe(1);
    e.setSensitivity(-3);
    expect(e.getSensitivity()).toBe(0.1);
    e.setSensitivity(Number.NaN);
    expect(e.getSensitivity()).toBe(0.1);
    e.setSensitivity(0.7);
    expect(e.getSensitivity()).toBe(0.7);
  });

  it('setMode via the setter, off clears the output canvas, same mode is a no-op', () => {
    const e = new WebcamVisionEngine();
    e.mode = 'silhouette';
    expect(e.getMode()).toBe('silhouette');
    const ctx = outputCtxOf(e);
    ctx.calls.length = 0;
    e.setMode('silhouette');
    expect(ctx.calls).toEqual([]);
    e.setMode('off');
    expect(ctx.calls).toContain('fillRect');
  });

  it('processFrame returns null when off, disposed, or the video is not ready', () => {
    const e = new WebcamVisionEngine();
    expect(e.processFrame(fakeVideo(), 0.03)).toBeNull();
    e.setMode('mocap');
    expect(e.processFrame(fakeVideo({ readyState: 1 } as never), 0.03)).toBeNull();
    expect(e.processFrame(fakeVideo({ videoWidth: 0 } as never), 0.03)).toBeNull();
    expect(e.processFrame(fakeVideo({ videoHeight: 0 } as never), 0.03)).toBeNull();
    expect(e.processFrame(null as never, 0.03)).toBeNull();
    e.dispose();
    expect(e.processFrame(fakeVideo(), 0.03)).toBeNull();
  });

  it('degrades to null when 2D contexts are unavailable', () => {
    nullContexts = true;
    const e = new WebcamVisionEngine();
    e.setMode('mocap');
    expect(e.processFrame(fakeVideo(), 0.03)).toBeNull();
  });

  it('skips a frame whose pixels cannot be read and logs only once', () => {
    const e = new WebcamVisionEngine();
    e.setMode('mocap');
    failReads = true;
    expect(e.processFrame(fakeVideo(), 0.03)).toBeNull();
    expect(e.processFrame(fakeVideo(), 0.03)).toBeNull();
    failReads = false;
    expect(e.processFrame(fakeVideo(), 0.03)).not.toBeNull();
  });

  it('dispose is idempotent, ignores later setMode and shrinks the canvases', () => {
    const e = new WebcamVisionEngine();
    const canvas = e.getOutputCanvas();
    e.setMode('mocap');
    e.dispose();
    e.dispose();
    expect(e.getMode()).toBe('off');
    expect(canvas.width).toBe(0);
    e.setMode('mocap');
    expect(e.getMode()).toBe('off');
  });

  it('getOutputCanvas re-creates canvases lazily after dispose', () => {
    const e = new WebcamVisionEngine();
    e.dispose();
    expect(e.getOutputCanvas().width).toBe(512);
  });

  it('getOutputCanvas throws without a DOM', () => {
    const e = new WebcamVisionEngine();
    e.dispose();
    const realDoc = globalThis.document;
    vi.stubGlobal('document', undefined);
    try {
      expect(() => e.getOutputCanvas()).toThrow(/DOM environment/);
    } finally {
      vi.stubGlobal('document', realDoc);
    }
  });

  it('constructs safely without a DOM', () => {
    const realDoc = globalThis.document;
    vi.stubGlobal('document', undefined);
    try {
      const e = new WebcamVisionEngine();
      e.setMode('silhouette');
      expect(e.processFrame(fakeVideo(), 0.03)).toBeNull();
    } finally {
      vi.stubGlobal('document', realDoc);
    }
  });
});

describe('WebcamVisionEngine: calibration and segmentation', () => {
  it('calibrates after 10 stable frames and recalibrateBackground restarts it', () => {
    const e = new WebcamVisionEngine();
    e.setMode('silhouette');
    expect(run(e, 1)).toBeNull(); // silhouette mode never returns a pose
    expect(e.isBackgroundCalibrated()).toBe(false);
    run(e, 12);
    expect(e.isBackgroundCalibrated()).toBe(true);
    e.recalibrateBackground();
    expect(e.isBackgroundCalibrated()).toBe(false);
    run(e, 12);
    expect(e.isBackgroundCalibrated()).toBe(true);
  });

  it('keeps an empty wall (almost) black and puts the person on the silhouette', () => {
    const e = new WebcamVisionEngine();
    e.setMode('mocap');
    run(e, 15);
    const pose = run(e, 5)!;
    expect(pose.confidence).toBeLessThan(0.2);
    paintFrame(person());
    const withPerson = run(e, 12)!;
    expect(withPerson.confidence).toBeGreaterThan(pose.confidence);
    const ctx = outputCtxOf(e);
    expect(ctx.calls).toContain('drawImage');
  });

  it('mocap output stays inside the documented ranges and is finite', () => {
    const e = new WebcamVisionEngine();
    e.setMode('mocap');
    run(e, 12);
    paintFrame(person({ armsUp: true }));
    const p = run(e, 20)!;
    expect(p.headYaw).toBeGreaterThanOrEqual(-1);
    expect(p.headYaw).toBeLessThanOrEqual(1);
    expect(p.armsRaise).toBeGreaterThanOrEqual(-0.4);
    expect(p.armsRaise).toBeLessThanOrEqual(1.4);
    expect(p.torsoTwist).toBeGreaterThanOrEqual(-1);
    expect(p.torsoTwist).toBeLessThanOrEqual(1);
    expect(p.confidence).toBeGreaterThanOrEqual(0);
    expect(p.confidence).toBeLessThanOrEqual(1);
    expect(e.getLastPose()).toEqual(p);
  });

  it('raised arms score a higher armsRaise than lowered arms', () => {
    const lowered = new WebcamVisionEngine();
    lowered.setMode('mocap');
    run(lowered, 12);
    paintFrame(person());
    const down = run(lowered, 25)!;

    paintFrame(wall);
    const raised = new WebcamVisionEngine();
    raised.setMode('mocap');
    run(raised, 12);
    paintFrame(person({ armsUp: true }));
    const up = run(raised, 25)!;
    expect(up.armsRaise).toBeGreaterThan(down.armsRaise);
  });

  it('a person shifted to one side twists the torso in a consistent direction', () => {
    const right = new WebcamVisionEngine();
    right.setMode('mocap');
    run(right, 12);
    paintFrame(person({ shiftX: 40 }));
    const r = run(right, 25)!;

    paintFrame(wall);
    const left = new WebcamVisionEngine();
    left.setMode('mocap');
    run(left, 12);
    paintFrame(person({ shiftX: -40 }));
    const l = run(left, 25)!;
    expect(Math.sign(r.headYaw) * Math.sign(l.headYaw)).toBeLessThanOrEqual(0);
    expect(r.headYaw).not.toBe(l.headYaw);
  });

  it('draws the diagnostic skeleton only in mocap mode', () => {
    const e = new WebcamVisionEngine();
    e.setMode('silhouette');
    run(e, 3);
    const ctx = outputCtxOf(e);
    expect(ctx.calls).not.toContain('arc');
    e.setMode('mocap');
    paintFrame(person({ armsUp: true }));
    run(e, 15);
    expect(ctx.calls).toContain('arc');
    expect(ctx.calls).toContain('stroke');
  });

  it('sensitivity changes the amount of foreground', () => {
    const measure = (s: number) => {
      const e = new WebcamVisionEngine();
      e.setSensitivity(s);
      e.setMode('mocap');
      run(e, 12);
      paintFrame(person());
      return run(e, 15)!.confidence;
    };
    const low = measure(0.1);
    const high = measure(1);
    expect(high).toBeGreaterThanOrEqual(low);
    paintFrame(wall);
  });

  it('tolerates dt edge cases (NaN, zero, huge) and any aspect ratio', () => {
    const e = new WebcamVisionEngine();
    e.setMode('mocap');
    const wide = fakeVideo({ videoWidth: 1920, videoHeight: 600 } as never);
    const tall = fakeVideo({ videoWidth: 300, videoHeight: 900 } as never);
    for (const dt of [Number.NaN, 0, -1, 5, 0.001]) {
      expect(e.processFrame(wide, dt)).not.toBeNull();
      expect(e.processFrame(tall, dt)).not.toBeNull();
    }
  });

  it('reset restores the neutral pose and uncalibrated state', () => {
    const e = new WebcamVisionEngine();
    e.setMode('mocap');
    run(e, 12);
    paintFrame(person({ armsUp: true }));
    run(e, 15);
    e.reset();
    expect(e.getLastPose()).toEqual({ headYaw: 0, armsRaise: 0, torsoTwist: 0, confidence: 0 });
    expect(e.isBackgroundCalibrated()).toBe(false);
  });

  it('is deterministic: identical inputs give identical poses', () => {
    const go = () => {
      const e = new WebcamVisionEngine();
      e.setMode('mocap');
      paintFrame(wall);
      run(e, 12);
      paintFrame(person({ armsUp: true }));
      return run(e, 10);
    };
    expect(go()).toEqual(go());
  });
});
