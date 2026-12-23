import type { DepthCompute } from './depthCompute';
import { aspectMatches, fitSize } from './depthGeometry';
import type { DepthKind, DepthNotice, DepthPlane, ParallaxOffset, RgbaImage } from './types';

/** An image the browser decoded (or a test double): only its natural size matters to the session. */
export type DepthImageSource = object;

/**
 * The canvas side of the pipeline, injected so everything else stays testable without a DOM.
 * `read` rasterizes an image at the given size (null when 2D canvas is unavailable); `output` makes the
 * surface the warped frame is written to and later uploaded by the engine as a texture.
 */
export interface DepthRasterizer {
  read(source: DepthImageSource, width: number, height: number): RgbaImage | null;
  output(width: number, height: number): DepthOutput | null;
}

export interface DepthOutput {
  /** The drawable the engine uploads (an `HTMLCanvasElement` in the browser). */
  readonly surface: object;
  readonly buffer: Uint8ClampedArray;
  /** Copies `buffer` onto `surface`. */
  commit(): void;
}

export type DepthMapResult = 'ok' | Exclude<DepthNotice, null>;

/** Frees a decoded `ImageBitmap` (up to ~16 MB) now instead of at garbage collection; other sources have no `close`. */
function closeSource(source: DepthImageSource | undefined): void {
  const close = (source as { close?: unknown } | undefined)?.close;
  if (typeof close === 'function') close.call(source);
}

/**
 * Pixel state of the depth feature for the image currently used as media source: the working-size RGBA
 * copy, the depth plane and the output surface. Lazy: nothing is rasterized until a frame is requested,
 * so loading an image costs nothing when the feature is off. The engine is never touched here.
 */
export class DepthSession {
  private source: DepthImageSource | null = null;
  private naturalW = 0;
  private naturalH = 0;
  private base: RgbaImage | null = null;
  private heuristic: DepthPlane | null = null;
  private map: { source: DepthImageSource; w: number; h: number } | null = null;
  private mapPlane: DepthPlane | null = null;
  private out: DepthOutput | null = null;
  private prepared = false;
  private compute: DepthCompute | null = null;
  private exportLocks = 0;
  private lockEpoch = 0;

  constructor(private readonly rasterizer: DepthRasterizer) {}

  setSource(source: DepthImageSource, width: number, height: number): void {
    this.source = source;
    this.naturalW = Math.max(1, Math.floor(width));
    this.naturalH = Math.max(1, Math.floor(height));
    this.base = null;
    this.heuristic = null;
    this.clearDepthMap(); // a depth map belongs to one picture
    this.out = null;
    this.prepared = false;
  }

  clearSource(): void {
    this.source = null;
    this.naturalW = 0;
    this.naturalH = 0;
    this.base = null;
    this.heuristic = null;
    this.clearDepthMap();
    this.out = null;
    this.prepared = false;
  }

  /** Loads the pixel math (a separate chunk, once). Rejects only if the chunk cannot be fetched. */
  async ensureCompute(): Promise<void> {
    if (!this.compute) this.compute = (await import('./depthCompute')).depthCompute;
  }

  hasCompute(): boolean {
    return this.compute !== null;
  }

  hasSource(): boolean {
    return this.source !== null;
  }

  /** The untouched image and its natural size, for restoring the plain media source. */
  original(): { source: DepthImageSource; width: number; height: number } | null {
    return this.source ? { source: this.source, width: this.naturalW, height: this.naturalH } : null;
  }

  kind(): DepthKind {
    if (!this.source) return 'none';
    return this.map ? 'map' : 'heuristic';
  }

  /**
   * Validates and stores a depth map for the current source. The map must have the aspect of the source
   * (same picture, any resolution). Never throws; a refused map leaves the previous state untouched.
   * An accepted `ImageBitmap` belongs to the session: closed once read, replaced or cleared. Never pass
   * a bitmap this session already read (or cleared): it is closed by then, `prepare()` cannot read it
   * back and silently falls back to the heuristic. Callers always decode a fresh one.
   */
  setDepthMap(mapSource: DepthImageSource, width: number, height: number): DepthMapResult {
    if (!this.source) return 'no-source';
    if (width < 1 || height < 1) return 'decode';
    if (!aspectMatches(this.naturalW, this.naturalH, width, height)) return 'aspect';
    if (this.map?.source !== mapSource) closeSource(this.map?.source);
    this.map = { source: mapSource, w: Math.floor(width), h: Math.floor(height) };
    this.mapPlane = null;
    return 'ok';
  }

  clearDepthMap(): void {
    closeSource(this.map?.source);
    this.map = null;
    this.mapPlane = null;
  }

  /** While an offline export drives the frames, the live loop must not touch the engine. */
  lockForExport(): void {
    this.exportLocks += 1;
  }

  unlockForExport(): void {
    this.exportLocks = Math.max(0, this.exportLocks - 1);
    this.lockEpoch += 1;
  }

  /** Changes every time an export hands the engine back, so the live loop knows it must present again. */
  epoch(): number {
    return this.lockEpoch;
  }

  isLocked(): boolean {
    return this.exportLocks > 0;
  }

  /** Rasterizes the working copy and computes the depth plane. False without `ensureCompute()` or 2D canvas. */
  prepare(): boolean {
    if (!this.source || !this.compute) return false;
    if (!this.prepared) {
      const size = fitSize(this.naturalW, this.naturalH);
      const base = this.rasterizer.read(this.source, size.width, size.height);
      if (!base) return false;
      this.base = base;
      this.heuristic = this.compute.heuristicDepth(base);
      this.prepared = true;
    }
    if (this.map && !this.mapPlane && this.base) {
      const raw = this.rasterizer.read(this.map.source, this.map.w, this.map.h);
      closeSource(this.map.source); // the plane replaces it: the source is never read again
      if (raw) this.mapPlane = this.compute.mapPlane(raw, this.base.width, this.base.height);
      else this.map = null; // cannot read the map back: fall back to the heuristic rather than failing
    }
    return true;
  }

  /** The depth plane in use (map if loaded, heuristic otherwise); null before `prepare()` succeeded. */
  depth(): DepthPlane | null {
    return this.mapPlane ?? this.heuristic;
  }

  /**
   * Warps the working image for `offset` and returns the surface plus its working size, or null when the
   * session is empty or the canvas is unavailable. The same surface is reused between calls.
   */
  render(
    offset: ParallaxOffset,
    strength: number,
    invert: boolean
  ): { surface: object; width: number; height: number } | null {
    if (!this.prepare() || !this.base) return null;
    const depth = this.depth();
    if (!depth) return null;
    this.out ??= this.rasterizer.output(this.base.width, this.base.height);
    if (!this.out) return null;
    this.compute?.warp(this.base, depth, offset, strength, invert, this.out.buffer);
    this.out.commit();
    return { surface: this.out.surface, width: this.base.width, height: this.base.height };
  }
}
