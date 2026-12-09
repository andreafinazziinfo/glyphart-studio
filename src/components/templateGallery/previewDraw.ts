import type { RenderStyleId, TemplateItem } from '../../types/studio';

/** Logical canvas size of a card preview (CSS pixels). */
export const PREVIEW_W = 264;
export const PREVIEW_H = 88;

const ASCII_GLYPHS = ' .:-=+*#%@';
const BRAILLE_GLYPHS = [' ', '⠁', '⠃', '⠇', '⠏', '⠟', '⠿', '⣿'];
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

type Rgb = [number, number, number];

export function parseHexRgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

export function hashSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

/** Everything a frame needs that does not change between frames of one template. */
export interface PreviewScene {
  c0: Rgb;
  c1: Rgb;
  c2: Rgb;
  renderStyle: RenderStyleId;
  glitchAmt: number;
  scanAmt: number;
  rgbSplit: number;
  kaleido: number;
  seed: number;
  patternMode: number;
  previewLines: string[];
}

export function createPreviewScene(template: TemplateItem): PreviewScene {
  const seed = hashSeed(template.id);
  return {
    c0: parseHexRgb(template.accent[0]),
    c1: parseHexRgb(template.accent[1]),
    c2: parseHexRgb(template.accent[2]),
    renderStyle: template.config.renderStyle ?? 'ascii',
    glitchAmt: template.config.glitch ?? 0,
    scanAmt: template.config.scanlines ?? 0,
    rgbSplit: template.config.rgbSplit ?? 0,
    kaleido: template.config.kaleidoscope ?? 0,
    seed,
    patternMode: Math.floor(seed * 4),
    previewLines: template.asciiPreview,
  };
}

type SampleField = (nx: number, ny: number) => number;
type ColorForLuma = (l: number) => string;

interface StyleDrawArgs {
  ctx: CanvasRenderingContext2D;
  sampleField: SampleField;
  colorForLuma: ColorForLuma;
}

/** Procedural luminance field (0..1) with an optional kaleidoscope fold; the pattern is picked per template. */
function createSampleField(scene: PreviewScene, t: number): SampleField {
  const { kaleido, patternMode } = scene;
  return (nx, ny) => {
    let x = nx * 2 - 1;
    let y = (ny * 2 - 1) * 0.55;
    if (kaleido >= 4) {
      const r = Math.hypot(x, y);
      const ang = Math.atan2(y, x);
      const seg = (Math.PI * 2) / kaleido;
      const folded = Math.abs((((ang % seg) + seg) % seg) - seg * 0.5);
      x = Math.cos(folded) * r;
      y = Math.sin(folded) * r;
    }
    const d = Math.hypot(x, y);
    if (patternMode === 0) {
      // Radial rings + plasma
      return 0.5 + 0.5 * Math.sin(d * 10 - t * 2.4 + Math.sin(x * 4 + t));
    }
    if (patternMode === 1) {
      // Flowing liquid ribbons
      return (
        0.5 +
        0.5 * Math.sin(x * 5.2 + Math.cos(y * 4.5 - t * 1.4) * 1.5 - t * 1.8) * Math.cos(y * 3.8 + t * 0.9)
      );
    }
    if (patternMode === 2) {
      // Spiral vortex
      const a = Math.atan2(y, x);
      return 0.5 + 0.5 * Math.sin(d * 11 - a * 3 - t * 2.2);
    }
    // Topographic ridges
    const v = Math.sin(x * 4.5 + t * 1.1) + Math.cos(y * 5.5 - t * 0.9);
    return Math.abs(Math.sin(v * 2.1 + t * 0.7));
  };
}

function drawHalftone({ ctx, sampleField, colorForLuma }: StyleDrawArgs): void {
  const step = 10;
  for (let py = 5; py < PREVIEW_H; py += step) {
    for (let px = 6; px < PREVIEW_W; px += step) {
      const l = sampleField(px / PREVIEW_W, py / PREVIEW_H);
      const r = Math.max(0.8, l * 3.7);
      ctx.fillStyle = colorForLuma(l);
      ctx.globalAlpha = 0.25 + l * 0.5;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawPixel({ ctx, sampleField, colorForLuma }: StyleDrawArgs): void {
  const cell = 10;
  for (let py = 2; py < PREVIEW_H; py += cell) {
    for (let px = 2; px < PREVIEW_W; px += cell) {
      const l = sampleField(px / PREVIEW_W, py / PREVIEW_H);
      if (l < 0.2) continue;
      ctx.fillStyle = colorForLuma(l);
      ctx.globalAlpha = 0.2 + l * 0.48;
      ctx.fillRect(px, py, cell - 2, cell - 2);
    }
  }
  ctx.globalAlpha = 1;
}

function drawAtkinson({ ctx, sampleField, colorForLuma }: StyleDrawArgs): void {
  const cell = 5;
  for (let py = 0; py < PREVIEW_H; py += cell) {
    const by = ((py / cell) | 0) & 3;
    for (let px = 0; px < PREVIEW_W; px += cell) {
      const bx = ((px / cell) | 0) & 3;
      const l = sampleField(px / PREVIEW_W, py / PREVIEW_H);
      const threshold = (BAYER_4X4[by][bx] + 0.5) / 16;
      if (l > threshold) {
        ctx.fillStyle = colorForLuma(Math.min(1, l + 0.15));
        ctx.globalAlpha = 0.35 + l * 0.35;
        ctx.fillRect(px, py, cell - 1, cell - 1);
      }
    }
  }
  ctx.globalAlpha = 1;
}

function drawBrailleDots({ ctx, sampleField, colorForLuma }: StyleDrawArgs): void {
  ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = 'top';
  const cw = 9;
  const ch = 12;
  for (let py = 3; py < PREVIEW_H - 8; py += ch) {
    for (let px = 4; px < PREVIEW_W - 8; px += cw) {
      const l = sampleField(px / PREVIEW_W, py / PREVIEW_H);
      const idx = Math.min(BRAILLE_GLYPHS.length - 1, Math.floor(l * BRAILLE_GLYPHS.length));
      if (idx === 0) continue;
      ctx.fillStyle = colorForLuma(l);
      ctx.globalAlpha = 0.28 + l * 0.45;
      ctx.fillText(BRAILLE_GLYPHS[idx], px, py);
    }
  }
  ctx.globalAlpha = 1;
}

function drawAsciiField({ ctx, sampleField, colorForLuma }: StyleDrawArgs): void {
  ctx.font = '9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = 'top';
  const cw = 9;
  const ch = 12;
  for (let py = 3; py < PREVIEW_H - 8; py += ch) {
    for (let px = 4; px < PREVIEW_W - 8; px += cw) {
      const l = sampleField(px / PREVIEW_W, py / PREVIEW_H);
      const idx = Math.min(ASCII_GLYPHS.length - 1, Math.floor(l * ASCII_GLYPHS.length));
      if (idx <= 1) continue;
      ctx.fillStyle = colorForLuma(l);
      ctx.globalAlpha = 0.22 + l * 0.38;
      ctx.fillText(ASCII_GLYPHS[idx], px, py);
    }
  }
  ctx.globalAlpha = 1;
}

/** Procedural background layer per render style; plain ASCII is the fallback. */
const STYLE_DRAWERS: Partial<Record<RenderStyleId, (args: StyleDrawArgs) => void>> = {
  halftone: drawHalftone,
  pixel: drawPixel,
  atkinson: drawAtkinson,
  braille_dots: drawBrailleDots,
};

function drawAmbientBackground(ctx: CanvasRenderingContext2D, scene: PreviewScene, t: number, boosted: boolean): void {
  const { c0, c1 } = scene;
  const W = PREVIEW_W;
  const H = PREVIEW_H;
  // Deep background tint
  ctx.fillStyle = '#050508';
  ctx.fillRect(0, 0, W, H);

  // Subtle radial ambient glow from accent
  const grad = ctx.createRadialGradient(
    W * (0.5 + 0.16 * Math.sin(t * 0.7)),
    H * (0.5 + 0.15 * Math.cos(t * 0.6)),
    4,
    W * 0.5,
    H * 0.5,
    W * 0.65
  );
  grad.addColorStop(0, `rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, ${boosted ? 0.24 : 0.16})`);
  grad.addColorStop(0.55, `rgba(${c0[0]}, ${c0[1]}, ${c0[2]}, 0.14)`);
  grad.addColorStop(1, 'rgba(5, 5, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
}

/** Signature ASCII preview overlay with live motion and an optional glitch tear. */
function drawSignatureText(ctx: CanvasRenderingContext2D, scene: PreviewScene, t: number, boosted: boolean): void {
  const { c1, c2, previewLines, glitchAmt, rgbSplit } = scene;
  const W = PREVIEW_W;
  const H = PREVIEW_H;

  // Darken center band gently for crisp ASCII signature legibility
  const band = ctx.createLinearGradient(0, 12, 0, H - 12);
  band.addColorStop(0, 'rgba(5,5,8,0.18)');
  band.addColorStop(0.5, 'rgba(5,5,8,0.58)');
  band.addColorStop(1, 'rgba(5,5,8,0.18)');
  ctx.fillStyle = band;
  ctx.fillRect(0, 10, W, H - 20);

  ctx.font = '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = 'top';
  const lineHeight = 15.5;
  const startY = Math.round((H - previewLines.length * lineHeight) * 0.5);

  const textGrad = ctx.createLinearGradient(12, 0, W - 12, 0);
  textGrad.addColorStop(0, `rgb(${c1[0]},${c1[1]},${c1[2]})`);
  textGrad.addColorStop(0.55, `rgb(${c2[0]},${c2[1]},${c2[2]})`);
  textGrad.addColorStop(1, '#ffffff');

  for (let i = 0; i < previewLines.length; i++) {
    const waveShift = Math.sin(t * 2.1 + i * 0.95) * (boosted ? 3.2 : 1.4);
    let glitchShift = 0;
    if (glitchAmt > 0.1) {
      const pulse = Math.sin(t * 9.3 + i * 3.7);
      if (pulse > 0.72) {
        glitchShift = (pulse - 0.72) * 28 * glitchAmt * (i % 2 === 0 ? 1 : -1);
      }
    }
    const y = startY + i * lineHeight;
    const x = 10 + waveShift + glitchShift;

    if (glitchAmt > 0.15 || rgbSplit > 0.25) {
      ctx.fillStyle = `rgba(${c2[0]}, ${c2[1]}, ${c2[2]}, 0.45)`;
      ctx.fillText(previewLines[i], x - 1.5, y);
    }

    ctx.fillStyle = textGrad;
    ctx.shadowColor = `rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, ${boosted ? 0.85 : 0.45})`;
    ctx.shadowBlur = boosted ? 8 : 4;
    ctx.fillText(previewLines[i], x, y);
  }
  ctx.shadowBlur = 0;
}

function drawScanlines(ctx: CanvasRenderingContext2D, scanAmt: number): void {
  if (scanAmt <= 0.05) return;
  ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.45, scanAmt * 0.65)})`;
  for (let sy = 0; sy < PREVIEW_H; sy += 3) {
    ctx.fillRect(0, sy, PREVIEW_W, 1);
  }
}

/** Draws one preview frame at `timeSec`; `boosted` (hover) speeds the motion up and strengthens the glow. */
export function drawPreviewFrame(
  ctx: CanvasRenderingContext2D,
  scene: PreviewScene,
  timeSec: number,
  boosted: boolean
): void {
  const t = timeSec * (boosted ? 1.7 : 0.85) + scene.seed * 12;
  drawAmbientBackground(ctx, scene, t, boosted);

  const { c0, c1, c2 } = scene;
  const colorForLuma: ColorForLuma = (l) => {
    const rgb = l < 0.5 ? mixRgb(c0, c1, l * 2) : mixRgb(c1, c2, (l - 0.5) * 2);
    return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  };
  const draw = STYLE_DRAWERS[scene.renderStyle] ?? drawAsciiField;
  draw({ ctx, sampleField: createSampleField(scene, t), colorForLuma });

  drawSignatureText(ctx, scene, t, boosted);
  drawScanlines(ctx, scene.scanAmt);
}
