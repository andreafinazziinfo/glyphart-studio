import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Box,
  Check,
  Code2,
  Layers,
  Repeat,
  Search,
  Sparkles,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { TEMPLATES } from '../data/templates';
import { Modal } from './ui/Modal';
import { RenderStyleId, TemplateCategory, TemplateItem } from '../types/studio';
import { useI18n } from '../i18n/i18n';
import { dataText } from '../i18n/dataText';

export interface TemplateGalleryModalProps {
  open: boolean;
  onClose: () => void;
  onApplyTemplate: (template: TemplateItem) => void;
  activeTemplateId?: string | null;
}

/** `all` = no filter; category names are data ids shown via `dataText('templateCategory', ...)`. */
type CategoryFilter = 'all' | TemplateCategory;
type StyleFilter = 'all' | RenderStyleId;

const CATEGORIES: TemplateCategory[] = [
  'SaaS Hero',
  'Cyber Humanoid',
  'Animali & Natura', // i18n-ignore: data category id
  'Oggetti & Sci-Fi', // i18n-ignore: data category id
  'Audio & VFX',
  'Retro CRT',
  '3D Showcase',
  'Typography',
];

const STYLE_FILTERS: { id: StyleFilter; label: string }[] = [
  { id: 'all', label: 'all' },
  { id: 'ascii', label: 'ASCII' },
  { id: 'halftone', label: 'Halftone' },
  { id: 'pixel', label: 'Pixel' },
  { id: 'atkinson', label: 'Atkinson' },
  { id: 'braille_dots', label: 'Braille' },
];

const RENDER_STYLE_LABEL: Record<RenderStyleId, string> = {
  ascii: 'ASCII HD',
  halftone: 'Halftone',
  pixel: 'Pixel',
  atkinson: 'Atkinson',
  braille_dots: 'Braille',
};

const ASCII_GLYPHS = ' .:-=+*#%@';
const BRAILLE_GLYPHS = [' ', '⠁', '⠃', '⠇', '⠏', '⠟', '⠿', '⣿'];
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function parseHexRgb(hex: string): [number, number, number] {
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

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function hashSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

interface TemplateLivePreviewProps {
  template: TemplateItem;
  isHovered: boolean;
}

const TemplateLivePreview: React.FC<TemplateLivePreviewProps> = React.memo(
  ({ template, isHovered }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const hoveredRef = useRef(isHovered);

    useEffect(() => {
      hoveredRef.current = isHovered;
    }, [isHovered]);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = 264;
      const H = 88;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const c0 = parseHexRgb(template.accent[0]);
      const c1 = parseHexRgb(template.accent[1]);
      const c2 = parseHexRgb(template.accent[2]);
      const renderStyle: RenderStyleId = template.config.renderStyle ?? 'ascii';
      const glitchAmt = template.config.glitch ?? 0;
      const scanAmt = template.config.scanlines ?? 0;
      const kaleido = template.config.kaleidoscope ?? 0;
      const seed = hashSeed(template.id);
      const patternMode = Math.floor(seed * 4);
      const previewLines = template.asciiPreview;

      const drawFrame = (timeSec: number, boosted: boolean) => {
        const t = timeSec * (boosted ? 1.7 : 0.85) + seed * 12;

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

        // Sample procedural luminance field
        const sampleField = (nx: number, ny: number): number => {
          let x = nx * 2 - 1;
          let y = (ny * 2 - 1) * 0.55;
          if (kaleido >= 4) {
            const r = Math.hypot(x, y);
            const ang = Math.atan2(y, x);
            const seg = (Math.PI * 2) / kaleido;
            const folded = Math.abs(((ang % seg) + seg) % seg - seg * 0.5);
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
              0.5 *
                Math.sin(x * 5.2 + Math.cos(y * 4.5 - t * 1.4) * 1.5 - t * 1.8) *
                Math.cos(y * 3.8 + t * 0.9)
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

        const colorForLuma = (l: number): string => {
          const rgb = l < 0.5 ? mixRgb(c0, c1, l * 2) : mixRgb(c1, c2, (l - 0.5) * 2);
          return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        };

        // Procedural background layer per renderStyle
        if (renderStyle === 'halftone') {
          const step = 10;
          for (let py = 5; py < H; py += step) {
            for (let px = 6; px < W; px += step) {
              const l = sampleField(px / W, py / H);
              const r = Math.max(0.8, l * 3.7);
              ctx.fillStyle = colorForLuma(l);
              ctx.globalAlpha = 0.25 + l * 0.5;
              ctx.beginPath();
              ctx.arc(px, py, r, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.globalAlpha = 1;
        } else if (renderStyle === 'pixel') {
          const cell = 10;
          for (let py = 2; py < H; py += cell) {
            for (let px = 2; px < W; px += cell) {
              const l = sampleField(px / W, py / H);
              if (l < 0.2) continue;
              ctx.fillStyle = colorForLuma(l);
              ctx.globalAlpha = 0.2 + l * 0.48;
              ctx.fillRect(px, py, cell - 2, cell - 2);
            }
          }
          ctx.globalAlpha = 1;
        } else if (renderStyle === 'atkinson') {
          const cell = 5;
          for (let py = 0; py < H; py += cell) {
            const by = ((py / cell) | 0) & 3;
            for (let px = 0; px < W; px += cell) {
              const bx = ((px / cell) | 0) & 3;
              const l = sampleField(px / W, py / H);
              const threshold = (BAYER_4X4[by][bx] + 0.5) / 16;
              if (l > threshold) {
                ctx.fillStyle = colorForLuma(Math.min(1, l + 0.15));
                ctx.globalAlpha = 0.35 + l * 0.35;
                ctx.fillRect(px, py, cell - 1, cell - 1);
              }
            }
          }
          ctx.globalAlpha = 1;
        } else if (renderStyle === 'braille_dots') {
          ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textBaseline = 'top';
          const cw = 9;
          const ch = 12;
          for (let py = 3; py < H - 8; py += ch) {
            for (let px = 4; px < W - 8; px += cw) {
              const l = sampleField(px / W, py / H);
              const idx = Math.min(BRAILLE_GLYPHS.length - 1, Math.floor(l * BRAILLE_GLYPHS.length));
              if (idx === 0) continue;
              ctx.fillStyle = colorForLuma(l);
              ctx.globalAlpha = 0.28 + l * 0.45;
              ctx.fillText(BRAILLE_GLYPHS[idx], px, py);
            }
          }
          ctx.globalAlpha = 1;
        } else {
          // ASCII HD field
          ctx.font = '9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textBaseline = 'top';
          const cw = 9;
          const ch = 12;
          for (let py = 3; py < H - 8; py += ch) {
            for (let px = 4; px < W - 8; px += cw) {
              const l = sampleField(px / W, py / H);
              const idx = Math.min(ASCII_GLYPHS.length - 1, Math.floor(l * ASCII_GLYPHS.length));
              if (idx <= 1) continue;
              ctx.fillStyle = colorForLuma(l);
              ctx.globalAlpha = 0.22 + l * 0.38;
              ctx.fillText(ASCII_GLYPHS[idx], px, py);
            }
          }
          ctx.globalAlpha = 1;
        }

        // Darken center band gently for crisp ASCII signature legibility
        const band = ctx.createLinearGradient(0, 12, 0, H - 12);
        band.addColorStop(0, 'rgba(5,5,8,0.18)');
        band.addColorStop(0.5, 'rgba(5,5,8,0.58)');
        band.addColorStop(1, 'rgba(5,5,8,0.18)');
        ctx.fillStyle = band;
        ctx.fillRect(0, 10, W, H - 20);

        // Signature ASCII preview overlay with live motion & optional glitch tear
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

          if (glitchAmt > 0.15 || (template.config.rgbSplit ?? 0) > 0.25) {
            ctx.fillStyle = `rgba(${c2[0]}, ${c2[1]}, ${c2[2]}, 0.45)`;
            ctx.fillText(previewLines[i], x - 1.5, y);
          }

          ctx.fillStyle = textGrad;
          ctx.shadowColor = `rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, ${boosted ? 0.85 : 0.45})`;
          ctx.shadowBlur = boosted ? 8 : 4;
          ctx.fillText(previewLines[i], x, y);
        }
        ctx.shadowBlur = 0;

        // Optional CRT Scanlines
        if (scanAmt > 0.05) {
          ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.45, scanAmt * 0.65)})`;
          for (let sy = 0; sy < H; sy += 3) {
            ctx.fillRect(0, sy, W, 1);
          }
        }
      };

      // Draw crisp initial frame right away
      drawFrame(0, hoveredRef.current);

      let rafId = 0;
      let isVisible = false;
      let lastDrawMs = 0;
      const startMs = performance.now();

      const tick = (now: number) => {
        if (!isVisible) return;
        const boosted = hoveredRef.current;
        const minInterval = boosted ? 16 : 42; // 60fps on hover, ~24fps idle in viewport
        if (now - lastDrawMs >= minInterval) {
          lastDrawMs = now;
          drawFrame((now - startMs) * 0.001, boosted);
        }
        rafId = window.requestAnimationFrame(tick);
      };

      const startLoop = () => {
        if (isVisible) return;
        isVisible = true;
        rafId = window.requestAnimationFrame(tick);
      };

      const stopLoop = () => {
        isVisible = false;
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      };

      if (typeof IntersectionObserver !== 'undefined') {
        const io = new IntersectionObserver(
          (entries) => {
            const entry = entries[0];
            if (entry && entry.isIntersecting) {
              startLoop();
            } else {
              stopLoop();
            }
          },
          { threshold: 0.05 }
        );
        io.observe(canvas);
        return () => {
          stopLoop();
          io.disconnect();
        };
      }

      startLoop();
      return () => {
        stopLoop();
      };
    }, [template]);

    return (
      <canvas
        ref={canvasRef}
        className="w-full h-[88px] block rounded-xl bg-[#050508] border border-white/10 transition-transform duration-300 group-hover:scale-[1.015]"
        aria-hidden="true"
      />
    );
  }
);

TemplateLivePreview.displayName = 'TemplateLivePreview';

interface TemplateCardProps {
  template: TemplateItem;
  isActive: boolean;
  onRemix: (template: TemplateItem) => void;
}

const TemplateCard: React.FC<TemplateCardProps> = React.memo(
  ({ template, isActive, onRemix }) => {
    const { t, locale } = useI18n();
    const [hovered, setHovered] = useState(false);
    const [c0, c1, c2] = template.accent;
    const renderStyle = template.config.renderStyle ?? 'ascii';
    const layerCount = template.config.layers?.filter((l) => l.enabled).length ?? 0;
    const hasOverlay = Boolean(template.config.overlay?.enabled);
    const hasGlsl = Boolean(template.config.customShader?.enabled);
    const hasAudio = Boolean(template.config.audioReactive);
    const hasLoop = Boolean(template.config.seamlessLoop);
    const hasSculpture =
      template.config.scene === 'model_3d' && Boolean(template.config.builtInSculpture);

    return (
      <article
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={`group relative rounded-2xl bg-[#0a0a0f] border transition-all duration-200 flex flex-col overflow-hidden hover:-translate-y-0.5 ${
          isActive
            ? 'border-sky-400/65 shadow-[0_0_28px_rgba(56,189,248,0.22)]'
            : 'border-white/10 hover:border-white/25 hover:shadow-[0_14px_38px_rgba(0,0,0,0.65)]'
        }`}
      >
        {/* Glowing Gradient Top Strip & Live Canvas Header */}
        <div
          className="relative px-3.5 pt-3 pb-3 border-b border-white/10 overflow-hidden"
          style={{
            background: `linear-gradient(135deg, ${c0}44 0%, ${c1}26 52%, ${c2}22 100%)`,
          }}
        >
          <div
            className="absolute inset-x-0 top-0 h-[2px] opacity-90"
            style={{
              background: `linear-gradient(90deg, ${c0}, ${c1}, ${c2})`,
            }}
          />

          {/* Category & Feature Badge */}
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-white/60 truncate">
              {dataText('templateCategory', template.category, 'name', template.category, locale)}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {isActive && (
                <span className="px-1.5 py-0.5 rounded-md bg-sky-500/25 border border-sky-400/50 text-[9px] font-mono font-semibold text-sky-200 flex items-center gap-1">
                  <Check className="w-2.5 h-2.5" />
                  {t('templates.active')}
                </span>
              )}
              <span
                className="px-2 py-0.5 rounded-md text-[9px] font-mono font-semibold tracking-wider uppercase border"
                style={{
                  backgroundColor: `${c1}22`,
                  borderColor: `${c1}66`,
                  color: c2,
                }}
              >
                {template.badge}
              </span>
            </div>
          </div>

          {/* Live Animated Mini Canvas Preview */}
          <div
            className="relative rounded-xl overflow-hidden"
            style={{
              boxShadow: `inset 0 0 24px ${c0}33, 0 0 18px ${c1}14`,
            }}
          >
            <TemplateLivePreview template={template} isHovered={hovered} />
          </div>
        </div>

        {/* Card Body */}
        <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-white group-hover:text-sky-200 transition-colors truncate">
                {dataText('template', template.id, 'name', template.name, locale)}
              </h3>
              <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                {template.accent.map((hex, idx) => (
                  <span
                    key={`${template.id}-dot-${idx}`}
                    className="w-2 h-2 rounded-full border border-white/25"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-white/55 mt-1.5 line-clamp-2">
              {dataText('template', template.id, 'description', template.description, locale)}
            </p>
          </div>

          {/* Feature Chips & Action */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono text-glyph-muted">
              <span className="px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/10">
                {RENDER_STYLE_LABEL[renderStyle]}
              </span>
              {layerCount > 0 ? (
                <span className="px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-400/25 text-purple-200 inline-flex items-center gap-1">
                  <Layers className="w-2.5 h-2.5" />
                  {layerCount + 1}-Layer
                </span>
              ) : (
                hasOverlay && (
                  <span className="px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-400/25 text-purple-200 inline-flex items-center gap-1">
                    <Layers className="w-2.5 h-2.5" />
                    2-Layer
                  </span>
                )
              )}
              {hasSculpture && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/25 text-emerald-200 inline-flex items-center gap-1">
                  <Box className="w-2.5 h-2.5" />
                  3D
                </span>
              )}
              {hasLoop && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/25 text-amber-200 inline-flex items-center gap-1">
                  <Repeat className="w-2.5 h-2.5" />
                  Loop
                </span>
              )}
              {hasGlsl && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/25 text-sky-200 inline-flex items-center gap-1">
                  <Code2 className="w-2.5 h-2.5" />
                  GLSL
                </span>
              )}
              {hasAudio && (
                <span className="px-1.5 py-0.5 rounded bg-fuchsia-500/15 border border-fuchsia-400/25 text-fuchsia-200 inline-flex items-center gap-1">
                  <Volume2 className="w-2.5 h-2.5" />
                  Audio
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => onRemix(template)}
              className={`w-full py-2 px-3 rounded-xl text-xs font-medium transition-all flex items-center justify-center gap-1.5 border ${
                isActive
                  ? 'bg-sky-500/25 hover:bg-sky-500/35 border-sky-400/50 text-white'
                  : 'bg-white/[0.05] hover:bg-gradient-to-r hover:from-sky-500/25 hover:to-purple-500/25 border-white/10 hover:border-sky-400/45 text-white/90 hover:text-white'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5 text-sky-300" />
              <span>{isActive ? t('templates.reload') : t('templates.remix')}</span>
            </button>
          </div>
        </div>
      </article>
    );
  }
);

TemplateCard.displayName = 'TemplateCard';

export const TemplateGalleryModal: React.FC<TemplateGalleryModalProps> = ({
  open,
  onClose,
  onApplyTemplate,
  activeTemplateId = null,
}) => {
  const { t, locale } = useI18n();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('all');
  const [selectedStyle, setSelectedStyle] = useState<StyleFilter>('all');

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      all: 0,
      'SaaS Hero': 0,
      'Cyber Humanoid': 0,
      'Animali & Natura': 0, // i18n-ignore: data category id
      'Oggetti & Sci-Fi': 0, // i18n-ignore: data category id
      'Audio & VFX': 0,
      'Retro CRT': 0,
      '3D Showcase': 0,
      Typography: 0,
    };
    for (const item of TEMPLATES) {
      const style = item.config.renderStyle ?? 'ascii';
      if (selectedStyle !== 'all' && style !== selectedStyle) continue;
      counts.all += 1;
      counts[item.category] += 1;
    }
    return counts;
  }, [selectedStyle]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return TEMPLATES.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      const style = item.config.renderStyle ?? 'ascii';
      if (selectedStyle !== 'all' && style !== selectedStyle) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        dataText('template', item.id, 'name', item.name, locale).toLowerCase().includes(q) ||
        dataText('template', item.id, 'description', item.description, locale).toLowerCase().includes(q) ||
        item.badge.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        RENDER_STYLE_LABEL[style].toLowerCase().includes(q) ||
        (item.config.builtInSculpture?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [search, selectedCategory, selectedStyle, locale]);

  const titleId = useId();
  const searchId = useId();

  if (!open) return null;

  const handleRemix = (template: TemplateItem) => {
    onApplyTemplate(template);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      labelledBy={titleId}
      fallbackFocusSelector="#hdr-templates, #hdr-menu"
      panelClassName="w-full max-w-6xl max-h-[90vh] rounded-2xl bg-[#07070c] border border-white/10 shadow-[0_28px_90px_rgba(0,0,0,0.95)] flex flex-col overflow-hidden"
    >
      <>
        {/* Top Header */}
        <div className="px-5 py-4 bg-[#050507] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/25 via-purple-500/20 to-white/10 border border-sky-400/30 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-sky-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 id={titleId} className="text-sm sm:text-base font-semibold text-white tracking-tight">
                  {t('templates.title')}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider bg-sky-500/15 border border-sky-400/30 text-sky-300">
                  {TEMPLATES.length} Preset v5.5
                </span>
              </div>
              <p className="text-[11px] font-mono text-glyph-muted truncate mt-0.5">
                {t('templates.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-glyph-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id={searchId}
                type="text"
                aria-label={t('templates.search')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('templates.searchPlaceholder')}
                className="w-full pl-8 pr-8 py-1.5 rounded-xl bg-[#0a0a0f] border border-white/10 focus:border-sky-400/50 focus:outline-none text-xs text-white placeholder:text-glyph-muted transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={t('palette.clear')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-glyph-muted hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('templates.close')}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white/65 hover:text-white transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category + Style Filter Bars */}
        <div className="px-5 py-3 bg-[#0a0a0f]/80 border-b border-white/10 space-y-2.5">
          {/* 8 Category Filter Pills */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['all', ...CATEGORIES] as CategoryFilter[]).map((cat) => {
                const isSelected = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2.5 py-1.5 rounded-full text-[11px] font-medium transition-all flex items-center gap-1.5 border ${
                      isSelected
                        ? 'bg-sky-500/20 border-sky-400/50 text-white shadow-[0_0_18px_rgba(56,189,248,0.22)]'
                        : 'bg-white/[0.03] border-white/10 text-white/60 hover:text-white hover:bg-white/[0.07] hover:border-white/20'
                    }`}
                  >
                    <span>{cat === 'all' ? t('templates.all') : dataText('templateCategory', cat, 'name', cat, locale)}</span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                        isSelected ? 'bg-sky-400/25 text-sky-200' : 'bg-white/5 text-glyph-muted'
                      }`}
                    >
                      {categoryCounts[cat]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Style Filter Pills + Counter */}
          <div className="flex items-center justify-between gap-3 flex-wrap pt-1 border-t border-white/[0.06]">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-mono uppercase tracking-wider text-glyph-muted mr-1">
                {t('templates.style')}
              </span>
              {STYLE_FILTERS.map((sf) => {
                const isSelected = selectedStyle === sf.id;
                return (
                  <button
                    key={sf.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedStyle(sf.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono transition-all border ${
                      isSelected
                        ? 'bg-purple-500/20 border-purple-400/50 text-purple-100 shadow-[0_0_14px_rgba(168,85,247,0.2)]'
                        : 'bg-white/[0.02] border-white/10 text-white/55 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    {sf.id === 'all' ? t('templates.allStyles') : sf.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] font-mono text-glyph-muted">
              {t('templates.shown', { count: filteredTemplates.length, total: TEMPLATES.length })}
            </span>
          </div>
        </div>

        {/* Responsive 3-Column Grid */}
        <div className="flex-1 overflow-y-auto studio-scroll p-5 bg-[#050507]">
          {filteredTemplates.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-3">
                <Search className="w-5 h-5 text-glyph-muted" />
              </div>
              <p className="text-sm font-medium text-white/80">
                {search ? t('templates.noneFor', { query: search }) : t('templates.noneFiltered')}
              </p>
              <p className="text-xs text-glyph-muted mt-1">
                {t('templates.tryHint')}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSelectedCategory('all');
                  setSelectedStyle('all');
                }}
                className="mt-4 px-3.5 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-medium text-sky-200 transition-colors"
              >
                {t('templates.resetFilters')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredTemplates.map((template) => (
                <TemplateCard
                  key={template.id}
                  template={template}
                  isActive={activeTemplateId === template.id}
                  onRemix={handleRemix}
                />
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 bg-[#050507] border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-glyph-muted">
          <span>{t('templates.footer')}</span>
          <span className="hidden sm:inline">{t('templates.escHint')}</span>
        </div>
      </>
    </Modal>
  );
};
