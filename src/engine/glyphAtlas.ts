import { ASCII_FONTS } from '../data/presets';
import { AsciiFontId } from '../types/studio';
import { resolveKineticLabel } from '../animation/textReveal/kineticReveal';
import type { GlyphFrame } from '../animation/textReveal/types';

/**
 * Power-of-Two 8x8 Glyph Atlas (64 glyphs) & Directional Edge Atlas Builders.
 * Supports full printable ASCII (letters A-Z/a-z, digits 0-9, all symbols), Unicode blocks, Braille, and selectable fonts.
 */

export function normalizeRamp64(raw: string): string {
  const chars = Array.from(raw.length > 0 ? raw : " .'`:-~=+*x%#W&@");
  let result = '';
  for (let i = 0; i < 64; i++) {
    const idx = Math.floor((i / 63) * (chars.length - 1));
    result += chars[idx] ?? ' ';
  }
  return result;
}

/**
 * Loads a user-provided .ttf / .otf / .woff / .woff2 font file via the browser FontFace API
 * and registers it in document.fonts, returning a sanitized CSS font-family name.
 */
export async function loadCustomFontFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const base = file.name
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 24);
  const familyName = base
    ? `GlyphCustom_${base}_${Date.now()}`
    : `GlyphCustom_${Date.now()}`;
  const face = new FontFace(familyName, buffer);
  const loadedFace = await face.load();
  document.fonts.add(loadedFace);
  return familyName;
}

function resolveFontStack(fontId: AsciiFontId, customFontName?: string | null): string {
  const fallback = ASCII_FONTS[fontId]?.stack ?? ASCII_FONTS.mono.stack;
  const trimmed = customFontName?.trim();
  if (trimmed) {
    const safeName = trimmed.replace(/["\\]/g, '');
    return `"${safeName}", monospace, ${fallback}`;
  }
  return fallback;
}

export function buildFillGlyphAtlas64(
  rampStr: string,
  fontId: AsciiFontId = 'mono',
  customFontName?: string | null
): HTMLCanvasElement {
  const normalized = Array.from(normalizeRamp64(rampStr));
  const cols = 8;
  const rows = 8;
  const cellW = 64;
  const cellH = 128;

  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;  // 512 (POT)
  canvas.height = rows * cellH; // 1024 (POT)

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const fontStack = resolveFontStack(fontId, customFontName);

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 80px ${fontStack}`;

  for (let i = 0; i < 64; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const ch = normalized[i] || ' ';
    ctx.fillText(ch, c * cellW + cellW * 0.5, r * cellH + cellH * 0.54);
  }
  return canvas;
}

export function buildEdgeGlyphAtlas(
  fontId: AsciiFontId = 'mono',
  customFontName?: string | null
): HTMLCanvasElement {
  const edgeChars = ['|', '-', '/', '\\'];
  const canvas = document.createElement('canvas');
  const cellW = 64;
  const cellH = 128;
  canvas.width = edgeChars.length * cellW; // 256
  canvas.height = cellH;                   // 128

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const fontStack = resolveFontStack(fontId, customFontName);

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 84px ${fontStack}`;

  for (let i = 0; i < edgeChars.length; i++) {
    ctx.fillText(edgeChars[i], i * cellW + cellW * 0.5, cellH * 0.54);
  }
  return canvas;
}

export function buildKineticTextCanvas(text: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const label = (text.trim() || 'GLYPHART').slice(0, 24);
  const len = label.length;
  const fontSize = Math.max(76, Math.min(220, Math.floor(860 / Math.max(len * 0.62, 1))));

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${fontSize}px -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif`;

  ctx.save();
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 32;
  ctx.fillStyle = '#b0c8ff';
  ctx.fillText(label, canvas.width * 0.5, canvas.height * 0.52);
  ctx.restore();

  const grad = ctx.createLinearGradient(0, canvas.height * 0.25, 0, canvas.height * 0.78);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.55, '#c4e0ff');
  grad.addColorStop(1, '#7c6dff');
  ctx.fillStyle = grad;
  ctx.fillText(label, canvas.width * 0.5, canvas.height * 0.52);

  return canvas;
}

/**
 * Same look as `buildKineticTextCanvas`, but glyph by glyph so a text reveal can hide, swap, offset and
 * scale each glyph (Piano v10 F5). `frames` come from `evaluateTextReveal(preset, resolveKineticLabel(text), t)`;
 * offsets are in em (font size) units. `buildKineticTextCanvas` itself is untouched, so scenes without a
 * reveal render exactly as before.
 */
export function buildKineticRevealCanvas(text: string, frames: readonly GlyphFrame[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const label = resolveKineticLabel(text);
  const glyphs = Array.from(label);
  const fontSize = Math.max(76, Math.min(220, Math.floor(860 / Math.max(label.length * 0.62, 1))));
  const cx = canvas.width * 0.5;
  const cy = canvas.height * 0.52;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${fontSize}px -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif`;

  // Slot centres from the advance of each prefix of the final label (kerning-aware, text stays centred).
  const total = ctx.measureText(label).width;
  const left = cx - total / 2;
  const slotCentre = (slot: number): number => {
    const before = ctx.measureText(glyphs.slice(0, slot).join('')).width;
    const own = ctx.measureText(glyphs[slot] ?? '\u2588').width;
    return left + before + own / 2;
  };

  frames.forEach((frame, i) => {
    if (frame.alpha <= 0 || frame.char.trim() === '') return;
    const x = slotCentre(frame.slot ?? i) + frame.dx * fontSize;
    const y = cy + frame.dy * fontSize;
    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0, frame.alpha));
    ctx.translate(x, y);
    ctx.scale(frame.scale, frame.scale);

    ctx.save();
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 32;
    ctx.fillStyle = '#b0c8ff';
    ctx.fillText(frame.char, 0, 0);
    ctx.restore();

    const grad = ctx.createLinearGradient(0, canvas.height * 0.25 - cy, 0, canvas.height * 0.78 - cy);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.55, '#c4e0ff');
    grad.addColorStop(1, '#7c6dff');
    ctx.fillStyle = grad;
    ctx.fillText(frame.char, 0, 0);
    ctx.restore();
  });

  return canvas;
}
