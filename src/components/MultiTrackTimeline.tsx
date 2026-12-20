import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  Palette,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Waves,
} from 'lucide-react';
import {
  EasingType,
  SavedPreset,
  StudioConfig,
  TimelineKeyframe,
  TimelineTrackId,
} from '../types/studio';
import { useI18n } from '../i18n/i18n';
import { ALL_TRACK_IDS, CubicBezierEditor, DEFAULT_CUBIC_BEZIER, DURATION_OPTIONS, EASING_OPTIONS, EasingCurvePreview, SPECTRUM_BAR_COUNT, clamp, formatTime, getEffectiveTracks, isRenderableKeyframe, keyframeAppliesToTrack, withSafeValues } from './timeline/timelineEasing';

export interface MultiTrackTimelineProps {
  config: StudioConfig;
  orbit: { yaw: number; pitch: number };
  keyframes: TimelineKeyframe[];
  duration: number;
  currentTime: number;
  playingTimeline: boolean;
  onDurationChange: (sec: number) => void;
  onSeek: (time: number) => void;
  onTogglePlay: () => void;
  onAddKeyframe?: (track?: TimelineTrackId) => void;
  onDeleteKeyframe: (id: string) => void;
  onUpdateKeyframeEasing: (id: string, easing: EasingType) => void;
  onUpdateKeyframeTracks?: (id: string, tracks: TimelineTrackId[]) => void;
  onUpdateKeyframeBezier?: (id: string, bezier: [number, number, number, number]) => void;
  onMoveKeyframe?: (id: string, newTime: number) => void;
  onDuplicateKeyframe?: (id: string) => void;
  audioSpectrum?: number[];
  presets: SavedPreset[];
  onSavePreset: (name: string) => void;
  onLoadPreset: (preset: SavedPreset) => void;
  onDeletePreset: (id: string) => void;
}


const TRACK_PILL_META: {
  id: TimelineTrackId;
  label: string;
  activeClass: string;
}[] = [
  {
    id: 'camera',
    label: 'Camera',
    activeClass: 'bg-sky-500/25 border-sky-400/60 text-sky-100',
  },
  {
    id: 'motion',
    label: 'Motion',
    activeClass: 'bg-blue-500/25 border-blue-400/60 text-blue-100',
  },
  {
    id: 'vfx',
    label: 'VFX',
    activeClass: 'bg-purple-500/25 border-purple-400/60 text-purple-100',
  },
  {
    id: 'palette',
    label: 'Palette',
    activeClass: 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100',
  },
];


interface KeyframeDragState {
  kfId: string;
  startX: number;
  moved: boolean;
  lastSnapped: number;
  container: HTMLDivElement | null;
}

export const MultiTrackTimeline: React.FC<MultiTrackTimelineProps> = ({
  config,
  orbit,
  keyframes,
  duration,
  currentTime,
  playingTimeline,
  onDurationChange,
  onSeek,
  onTogglePlay,
  onAddKeyframe,
  onDeleteKeyframe,
  onUpdateKeyframeEasing,
  onUpdateKeyframeTracks,
  onUpdateKeyframeBezier,
  onMoveKeyframe,
  onDuplicateKeyframe,
  audioSpectrum,
  presets,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
}) => {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState<boolean>(false);
  const [selectedKfId, setSelectedKfId] = useState<string | null>(null);
  const [draggingKfId, setDraggingKfId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState<string>('');
  const [scrubbing, setScrubbing] = useState<boolean>(false);
  const [bezierEditorOpen, setBezierEditorOpen] = useState<boolean>(false);
  const [localBezierFallback, setLocalBezierFallback] = useState<{
    kfId: string;
    value: [number, number, number, number];
  } | null>(null);

  const trackAreaRef = useRef<HTMLDivElement | null>(null);
  const compactBarRef = useRef<HTMLDivElement | null>(null);
  const kfDragRef = useRef<KeyframeDragState | null>(null);

  const safeDuration = Number.isFinite(duration) ? Math.max(0.5, duration) : 0.5;

  // Defence in depth (TD-031): project import already normalizes keyframes, but a render crash here
  // unmounts the whole panel, so entries without usable `values` are repaired or skipped locally.
  const sortedKeyframes = useMemo(
    () => keyframes.filter(isRenderableKeyframe).map(withSafeValues).sort((a, b) => a.time - b.time),
    [keyframes]
  );

  const selectedKf = useMemo(() => {
    if (sortedKeyframes.length === 0) return null;
    if (selectedKfId) {
      const match = sortedKeyframes.find((k) => k.id === selectedKfId);
      if (match) return match;
    }
    return sortedKeyframes[sortedKeyframes.length - 1];
  }, [sortedKeyframes, selectedKfId]);

  const activeSelectedId = selectedKf?.id ?? null;

  const spectrumBars = useMemo(() => {
    if (!audioSpectrum || audioSpectrum.length === 0) return null;
    const len = audioSpectrum.length;
    const bars: number[] = [];
    for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
      const start = Math.floor((i * len) / SPECTRUM_BAR_COUNT);
      const end = Math.max(start + 1, Math.floor(((i + 1) * len) / SPECTRUM_BAR_COUNT));
      let sum = 0;
      let count = 0;
      for (let j = start; j < end && j < len; j++) {
        const raw = audioSpectrum[j];
        if (Number.isFinite(raw)) {
          sum += raw;
          count++;
        }
      }
      const avg = count > 0 ? sum / count : 0;
      const normalized = avg > 1 ? avg / 255 : avg;
      bars.push(clamp(normalized, 0.04, 1));
    }
    return bars;
  }, [audioSpectrum]);

  const playheadPct = clamp((currentTime / safeDuration) * 100, 0, 100);

  const seekFromClientX = useCallback(
    (clientX: number, container: HTMLDivElement | null) => {
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      onSeek(Number((ratio * safeDuration).toFixed(2)));
    },
    [onSeek, safeDuration]
  );

  const handleTrackPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    targetRef: React.RefObject<HTMLDivElement | null>
  ) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setScrubbing(true);
    seekFromClientX(e.clientX, targetRef.current);
  };

  const handleTrackPointerMove = (
    e: React.PointerEvent<HTMLDivElement>,
    targetRef: React.RefObject<HTMLDivElement | null>
  ) => {
    if (!scrubbing) return;
    seekFromClientX(e.clientX, targetRef.current);
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    setScrubbing(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleKeyframePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    kf: TimelineKeyframe,
    containerRef: React.RefObject<HTMLDivElement | null>
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedKfId(kf.id);
    kfDragRef.current = {
      kfId: kf.id,
      startX: e.clientX,
      moved: false,
      lastSnapped: kf.time,
      container: containerRef.current,
    };
  };

  const handleKeyframePointerMove = (
    e: React.PointerEvent<HTMLButtonElement>,
    kf: TimelineKeyframe
  ) => {
    const drag = kfDragRef.current;
    if (!drag || drag.kfId !== kf.id) return;
    e.stopPropagation();

    if (!drag.moved && Math.abs(e.clientX - drag.startX) > 3) {
      drag.moved = true;
      setDraggingKfId(kf.id);
    }

    if (!drag.moved || !drag.container) return;
    const rect = drag.container.getBoundingClientRect();
    if (rect.width <= 0) return;

    const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    const snappedTime = clamp(Math.round(ratio * safeDuration * 10) / 10, 0, safeDuration);

    if (snappedTime !== drag.lastSnapped) {
      drag.lastSnapped = snappedTime;
      onMoveKeyframe?.(kf.id, snappedTime);
    }
  };

  const handleKeyframePointerUp = (
    e: React.PointerEvent<HTMLButtonElement>,
    kf: TimelineKeyframe
  ) => {
    const drag = kfDragRef.current;
    if (!drag || drag.kfId !== kf.id) return;
    e.stopPropagation();

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const wasMoved = drag.moved;
    kfDragRef.current = null;
    setDraggingKfId(null);

    if (!wasMoved) {
      setSelectedKfId(kf.id);
      onSeek(kf.time);
    }
  };

  const handleKeyframeKeyClick = (
    e: React.MouseEvent<HTMLButtonElement>,
    kf: TimelineKeyframe
  ) => {
    e.stopPropagation();
    // Keyboard activation (Enter / Space) has detail === 0; pointer clicks are handled in pointerUp
    if (e.detail === 0) {
      setSelectedKfId(kf.id);
      onSeek(kf.time);
    }
  };

  /**
   * Keyboard alternative to dragging a keyframe: Arrow Left/Right nudge it by 0.1 s (Shift: 1 s),
   * Delete / Backspace removes it. Focus moves to the "KF" button after a delete.
   */
  const handleKeyframeKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, kf: TimelineKeyframe) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      const step = (e.shiftKey ? 1 : 0.1) * (e.key === 'ArrowLeft' ? -1 : 1);
      const next = clamp(Math.round((kf.time + step) * 10) / 10, 0, safeDuration);
      setSelectedKfId(kf.id);
      onMoveKeyframe?.(kf.id, next);
      onSeek(next);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      onDeleteKeyframe(kf.id);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-add-keyframe]')?.focus());
    }
  };

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setNameInput('');
  };

  // Generate ruler ticks cleanly based on duration
  const rulerTicks = useMemo(() => {
    const step = safeDuration <= 6 ? 1 : safeDuration <= 16 ? 2 : 4;
    const ticks: { time: number; pct: number; major: boolean }[] = [];
    const subStep = step / 2;
    for (let t = 0; t <= safeDuration + 0.001; t += subStep) {
      const clampedT = Math.min(t, safeDuration);
      const major = Math.abs(clampedT % step) < 0.01 || clampedT === safeDuration;
      ticks.push({
        time: clampedT,
        pct: (clampedT / safeDuration) * 100,
        major,
      });
    }
    return ticks;
  }, [safeDuration]);

  // Gradient bar for Palette Colors track across keyframes scoped to palette
  const paletteTrackGradient = useMemo(() => {
    const paletteKfs = sortedKeyframes.filter((kf) => keyframeAppliesToTrack(kf, 'palette'));
    if (paletteKfs.length >= 2) {
      const stops = paletteKfs.map((kf) => {
        const pct = clamp((kf.time / safeDuration) * 100, 0, 100).toFixed(1);
        const accent = kf.values.colors[1] || kf.values.colors[2] || '#38bdf8';
        return `${accent} ${pct}%`;
      });
      return `linear-gradient(90deg, ${stops.join(', ')})`;
    }
    return `linear-gradient(90deg, ${config.colors[0]}, ${config.colors[1]}, ${config.colors[2]}, ${config.colors[3]})`;
  }, [sortedKeyframes, safeDuration, config.colors]);

  // Independent span line between first and last keyframe per track
  const keyframeSpanByTrack = useMemo(() => {
    const result: Record<TimelineTrackId, { left: number; width: number } | null> = {
      camera: null,
      motion: null,
      vfx: null,
      palette: null,
    };
    for (const trackId of ALL_TRACK_IDS) {
      const laneKfs = sortedKeyframes.filter((kf) => keyframeAppliesToTrack(kf, trackId));
      if (laneKfs.length < 2) continue;
      const firstPct = clamp((laneKfs[0].time / safeDuration) * 100, 0, 100);
      const lastPct = clamp((laneKfs[laneKfs.length - 1].time / safeDuration) * 100, 0, 100);
      result[trackId] = { left: firstPct, width: Math.max(0, lastPct - firstPct) };
    }
    return result;
  }, [sortedKeyframes, safeDuration]);

  const activeSelectedBezier = useMemo<[number, number, number, number]>(() => {
    if (!selectedKf) return DEFAULT_CUBIC_BEZIER;
    if (selectedKf.cubicBezier) return selectedKf.cubicBezier;
    if (localBezierFallback && localBezierFallback.kfId === selectedKf.id) {
      return localBezierFallback.value;
    }
    return DEFAULT_CUBIC_BEZIER;
  }, [localBezierFallback, selectedKf]);

  const activeSelectedTracks = useMemo<TimelineTrackId[]>(
    () => (selectedKf ? getEffectiveTracks(selectedKf) : ALL_TRACK_IDS),
    [selectedKf]
  );

  const handleToggleKeyframeTrack = useCallback(
    (trackId: TimelineTrackId) => {
      if (!selectedKf) return;
      const current = getEffectiveTracks(selectedKf);
      const hasTrack = current.includes(trackId);
      if (hasTrack && current.length <= 1) return;
      const next = hasTrack
        ? current.filter((id) => id !== trackId)
        : ALL_TRACK_IDS.filter((id) => id === trackId || current.includes(id));
      onUpdateKeyframeTracks?.(selectedKf.id, next);
    },
    [onUpdateKeyframeTracks, selectedKf]
  );

  const handleBezierChange = useCallback(
    (nextBezier: [number, number, number, number]) => {
      if (!selectedKf) return;
      setLocalBezierFallback({ kfId: selectedKf.id, value: nextBezier });
      if (selectedKf.easing !== 'bezier') {
        onUpdateKeyframeEasing(selectedKf.id, 'bezier');
      }
      onUpdateKeyframeBezier?.(selectedKf.id, nextBezier);
    },
    [onUpdateKeyframeBezier, onUpdateKeyframeEasing, selectedKf]
  );

  const tracks = useMemo<
    {
      id: TimelineTrackId;
      label: string;
      shortLabel: string;
      readout: string;
      icon: React.ReactNode;
      lineClass: string;
      diamondClass: string;
      selectedClass: string;
      addBtnClass: string;
      tooltipFor: (kf: TimelineKeyframe) => string;
    }[]
  >(
    () => [
      {
        id: 'camera',
        label: 'Camera & Scene',
        shortLabel: 'Camera',
        readout: `Y${Math.round((orbit.yaw * 180) / Math.PI)}° S${config.speed.toFixed(1)}`,
        icon: <Camera className="w-2.5 h-2.5 text-sky-400 shrink-0" />,
        lineClass: 'bg-sky-400/35',
        diamondClass: 'bg-sky-400 border-sky-200',
        selectedClass:
          'bg-white border-sky-300 ring-2 ring-white/95 shadow-[0_0_12px_rgba(255,255,255,0.9),0_0_10px_rgba(56,189,248,0.95)]',
        addBtnClass: 'hover:bg-sky-500/25 hover:border-sky-400/50 hover:text-sky-200',
        tooltipFor: (kf: TimelineKeyframe) =>
          `${kf.label} (${formatTime(kf.time)}, ${kf.easing}) — Speed ${kf.values.speed.toFixed(2)}, Scale ${kf.values.scale.toFixed(2)}, Yaw ${kf.values.orbitYaw.toFixed(2)} · ${t('timeline.dragToMove')}`,
      },
      {
        id: 'motion',
        label: 'Motion & Warp',
        shortLabel: 'Motion',
        readout: `${config.cellSize}px W${Math.round(config.waveWarp * 100)}%`,
        icon: <Waves className="w-2.5 h-2.5 text-blue-400 shrink-0" />,
        lineClass: 'bg-blue-400/35',
        diamondClass: 'bg-blue-400 border-blue-200',
        selectedClass:
          'bg-white border-blue-300 ring-2 ring-white/95 shadow-[0_0_12px_rgba(255,255,255,0.9),0_0_10px_rgba(96,165,250,0.95)]',
        addBtnClass: 'hover:bg-blue-500/25 hover:border-blue-400/50 hover:text-blue-200',
        tooltipFor: (kf: TimelineKeyframe) =>
          `${kf.label} (${formatTime(kf.time)}, ${kf.easing}) — Cell ${kf.values.cellSize}px, Warp ${kf.values.waveWarp.toFixed(2)}, Kaleid ${kf.values.kaleidoscope} · ${t('timeline.dragToMove')}`,
      },
      {
        id: 'vfx',
        label: 'Pro VFX',
        shortLabel: 'VFX',
        readout: `B${Math.round(config.bloom * 100)} G${Math.round(config.glitch * 100)}`,
        icon: <Sparkles className="w-2.5 h-2.5 text-purple-400 shrink-0" />,
        lineClass: 'bg-purple-400/35',
        diamondClass: 'bg-purple-400 border-purple-200',
        selectedClass:
          'bg-white border-purple-300 ring-2 ring-white/95 shadow-[0_0_12px_rgba(255,255,255,0.9),0_0_10px_rgba(192,132,252,0.95)]',
        addBtnClass: 'hover:bg-purple-500/25 hover:border-purple-400/50 hover:text-purple-200',
        tooltipFor: (kf: TimelineKeyframe) =>
          `${kf.label} (${formatTime(kf.time)}, ${kf.easing}) — Bloom ${kf.values.bloom.toFixed(2)}, Trails ${kf.values.trails.toFixed(2)}, Glitch ${kf.values.glitch.toFixed(2)} · ${t('timeline.dragToMove')}`,
      },
      {
        id: 'palette',
        label: 'Palette Colors',
        shortLabel: 'Palette',
        readout: '',
        icon: <Palette className="w-2.5 h-2.5 text-sky-300 shrink-0" />,
        lineClass: '',
        diamondClass: 'border-white/90',
        selectedClass:
          'border-white ring-2 ring-white/95 shadow-[0_0_12px_rgba(255,255,255,0.95),0_0_10px_rgba(56,189,248,0.85)]',
        addBtnClass: 'hover:bg-cyan-500/25 hover:border-cyan-400/50 hover:text-cyan-200',
        tooltipFor: (kf: TimelineKeyframe) =>
          `${kf.label} (${formatTime(kf.time)}, ${kf.easing}) — Colors ${kf.values.colors.join(', ')} · ${t('timeline.dragToMove')}`,
      },
    ],
    [config.bloom, config.cellSize, config.glitch, config.speed, config.waveWarp, orbit.yaw, t]
  );

  return (
    <footer aria-label={t('timeline.region')}
      className={`relative shrink-0 border-t border-white/10 bg-[#05060a]/95 backdrop-blur-xl flex flex-col transition-[height] duration-200 select-none ${
        expanded ? 'h-[145px]' : 'h-12'
      }`}
    >
      {/* Floating Interactive 140x96 SVG Cubic Bézier Curve Editor */}
      {bezierEditorOpen && selectedKf && (
        <CubicBezierEditor
          value={activeSelectedBezier}
          onChange={handleBezierChange}
          onClose={() => setBezierEditorOpen(false)}
        />
      )}

      {/* Top Bar (48px in compact mode, 36px in expanded mode) */}
      <div
        className={`relative shrink-0 px-3 flex items-center justify-between gap-2.5 overflow-x-auto overflow-y-hidden studio-scroll ${
          expanded ? 'h-9 border-b border-white/[0.08]' : 'h-12'
        }`}
      >
        {/* Subtle 16-Bar Live Audio Spectrum Visualizer in Header Background (Expanded Mode) */}
        {expanded && spectrumBars && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-full flex items-end gap-[2px] px-3 opacity-25 overflow-hidden"
          >
            {spectrumBars.map((level, idx) => (
              <div
                key={`hdr-spec-${idx}`}
                style={{ height: `${Math.round(level * 100)}%` }}
                className="flex-1 rounded-t-sm bg-gradient-to-t from-sky-500/70 via-blue-400/60 to-purple-400/80 transition-[height] duration-75"
              />
            ))}
          </div>
        )}

        {/* Left: Collapse Toggle + Transport + Duration + Add KF */}
        <div className="relative z-10 flex items-center gap-1.5 shrink-0">
          <TimelineTransportControls
            expanded={expanded}
            keyframeCount={sortedKeyframes.length}
            playingTimeline={playingTimeline}
            currentTime={currentTime}
            onToggleExpanded={() => setExpanded((e) => !e)}
            onTogglePlay={onTogglePlay}
          />

          <select
            value={duration}
            onChange={(e) => onDurationChange(Number(e.target.value))}
            className="bg-black border border-white/10 rounded-md px-1.5 py-1 font-mono text-[10px] text-white/70 focus:border-sky-400 focus:outline-none"
            title={t('timeline.duration')}
            aria-label={t('timeline.duration')}
          >
            {DURATION_OPTIONS.map((sec) => (
              <option key={sec} value={sec}>
                {sec}s
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onAddKeyframe?.()}
            data-add-keyframe=""
            aria-label={t('timeline.addKfLabel')}
            className="px-2 py-1 rounded-md bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 font-mono text-[10px] text-sky-100 flex items-center gap-1 transition-colors"
            title={t('timeline.addKfTitle')}
          >
            <Plus className="w-3 h-3" />
            <span>KF</span>
          </button>

          {/* Selected Keyframe Easing, Live Curve Preview, Track Scope Pills, Duplicate & Delete Controls */}
          {selectedKf && (
            <div className="flex items-center gap-1.5 pl-1.5 ml-0.5 border-l border-white/10">
              <span
                className="w-2 h-2 rotate-45 bg-white border border-sky-300 ring-1 ring-white/80 shadow-[0_0_8px_rgba(56,189,248,0.9)] shrink-0"
                title={t('timeline.selectedKf', { label: selectedKf.label, time: formatTime(selectedKf.time) })}
              />
              <span className="font-mono text-[9.5px] text-sky-200 tabular-nums hidden xl:inline">
                {formatTime(selectedKf.time)}
              </span>

              <select
                aria-label="Easing keyframe"
                value={selectedKf.easing}
                onChange={(e) => {
                  const nextEasing = e.target.value as EasingType;
                  onUpdateKeyframeEasing(selectedKf.id, nextEasing);
                  if (nextEasing === 'bezier') {
                    setBezierEditorOpen(true);
                    if (!selectedKf.cubicBezier) {
                      onUpdateKeyframeBezier?.(selectedKf.id, activeSelectedBezier);
                    }
                  }
                }}
                className="bg-black border border-purple-400/35 rounded-md px-1.5 py-0.5 font-mono text-[10px] text-purple-200 focus:border-purple-400 focus:outline-none"
                title={t('timeline.easingCurveSelected')}
              >
                {EASING_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <EasingCurvePreview
                easing={selectedKf.easing}
                cubicBezier={activeSelectedBezier}
                active={bezierEditorOpen}
                onClick={() => setBezierEditorOpen((open) => !open)}
              />

              {/* Track-Scope Toggle Pills (Camera, Motion, VFX, Palette) */}
              <div
                className="flex items-center gap-0.5 px-1 py-0.5 rounded-md bg-white/[0.03] border border-white/10 shrink-0"
                role="group"
                aria-label={t('timeline.trackScope')}
              >
                {TRACK_PILL_META.map((pill) => {
                  const isActive = activeSelectedTracks.includes(pill.id);
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleToggleKeyframeTrack(pill.id)}
                      className={`px-1.5 py-0.5 rounded font-mono text-[9px] border transition-colors cursor-pointer ${
                        isActive
                          ? pill.activeClass
                          : 'bg-transparent border-transparent text-glyph-muted hover:text-white/70 hover:bg-white/[0.05]'
                      }`}
                      title={isActive ? t('timeline.trackOn', { track: pill.label }) : t('timeline.trackOff', { track: pill.label })}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => onDuplicateKeyframe?.(selectedKf.id)}
                className="px-1.5 py-0.5 rounded-md bg-sky-500/15 hover:bg-sky-500/30 border border-sky-400/35 font-mono text-[9.5px] text-sky-200 flex items-center gap-1 transition-colors shrink-0"
                title={t('timeline.duplicate')}
              >
                <Copy className="w-2.5 h-2.5" />
                <span>{t('timeline.copyKf')}</span>
              </button>

              <button
                type="button"
                onClick={() => onDeleteKeyframe(selectedKf.id)}
                className="p-1 rounded-md bg-red-500/10 hover:bg-red-500/25 border border-red-400/25 text-red-300 transition-colors"
                title={t('timeline.deleteKf')}
                aria-label={t('timeline.deleteKf')}
              >
                <Trash2 className="w-2.5 h-2.5" />
              </button>
            </div>
          )}
        </div>

        {/* Center (Compact Mode only): Inline Scrubbable Mini-Track */}
        {!expanded && (
          <div className="relative z-10 flex-1 min-w-[140px] max-w-md px-2">
            <div
              ref={compactBarRef}
              onPointerDown={(e) => handleTrackPointerDown(e, compactBarRef)}
              onPointerMove={(e) => handleTrackPointerMove(e, compactBarRef)}
              onPointerUp={handleTrackPointerUp}
              onPointerCancel={handleTrackPointerUp}
              className="relative h-7 flex items-center cursor-ew-resize group"
              title={t('timeline.scrubHint')}
            >
              {/* Subtle 16-Bar Live Audio Spectrum Mini-Track */}
              {spectrumBars && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0.5 top-0.5 flex items-end gap-[2px] opacity-40"
                >
                  {spectrumBars.map((level, idx) => (
                    <div
                      key={`cmp-spec-${idx}`}
                      style={{ height: `${Math.round(level * 100)}%` }}
                      className="flex-1 rounded-t-[2px] bg-gradient-to-t from-sky-400/75 via-blue-400/65 to-purple-500/80 transition-[height] duration-75"
                    />
                  ))}
                </div>
              )}

              {/* Track rail */}
              <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden relative z-[5]">
                <div
                  className="h-full bg-gradient-to-r from-blue-500/70 via-sky-400/75 to-purple-500/75"
                  style={{ width: `${playheadPct}%` }}
                />
              </div>

              {/* Draggable Diamond Keyframe Markers */}
              {sortedKeyframes.map((kf) => {
                const leftPct = clamp((kf.time / safeDuration) * 100, 0, 100);
                const isSelected = kf.id === activeSelectedId;
                const isDragging = kf.id === draggingKfId;
                const scopeLabel =
                  kf.trackMask && kf.trackMask.length > 0 && kf.trackMask.length < 4
                    ? ` [${kf.trackMask.join(', ')}]`
                    : '';
                return (
                  <button
                    key={kf.id}
                    type="button"
                    aria-pressed={isSelected}
                    aria-keyshortcuts="ArrowLeft ArrowRight Delete"
                    onKeyDown={(e) => handleKeyframeKeyDown(e, kf)}
                    onClick={(e) => handleKeyframeKeyClick(e, kf)}
                    onPointerDown={(e) => handleKeyframePointerDown(e, kf, compactBarRef)}
                    onPointerMove={(e) => handleKeyframePointerMove(e, kf)}
                    onPointerUp={(e) => handleKeyframePointerUp(e, kf)}
                    onPointerCancel={(e) => handleKeyframePointerUp(e, kf)}
                    style={{ left: `${leftPct}%` }}
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border transition-transform ${
                      isDragging ? 'cursor-grabbing scale-135' : 'cursor-grab'
                    } ${
                      isSelected
                        ? 'bg-white border-sky-300 ring-2 ring-white/95 scale-125 z-20 shadow-[0_0_12px_rgba(255,255,255,0.95),0_0_10px_rgba(56,189,248,0.9)]'
                        : 'bg-purple-400 border-purple-200 hover:scale-125 z-10'
                    }`}
                    title={`${kf.label} (${formatTime(kf.time)} • ${kf.easing})${scopeLabel} · ${t('timeline.kfHint')}`}
                    aria-label={t('timeline.kfAt', { label: kf.label, time: formatTime(kf.time) })}
                  />
                );
              })}

              {/* Playhead Handle */}
              <div
                style={{ left: `${playheadPct}%` }}
                className="pointer-events-none absolute top-0.5 bottom-0.5 -translate-x-1/2 w-0.5 bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.9)] z-30"
              >
                <div className="w-2 h-2 rounded-full bg-white border border-sky-400 -translate-x-[3px] -translate-y-0.5" />
              </div>
            </div>
          </div>
        )}

        {/* Right: Saved Presets Chips + Save Form */}
        <div className="relative z-10 flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-1 max-w-[260px] overflow-x-auto studio-scroll">
            {presets.map((p) => (
              <div
                key={p.id}
                className="inline-flex items-center rounded-md bg-white/[0.04] border border-white/10 overflow-hidden shrink-0"
              >
                <button
                  type="button"
                  onClick={() => onLoadPreset(p)}
                  className="px-2 py-0.5 text-[10px] font-mono text-sky-200 hover:bg-sky-500/20 flex items-center gap-1.5 transition-colors"
                  title={t('timeline.loadPreset', { name: p.name })}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      background: `linear-gradient(135deg, ${p.config.colors[1]}, ${p.config.colors[2]})`,
                    }}
                  />
                  <span>{p.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePreset(p.id)}
                  className="px-1 py-0.5 text-glyph-muted hover:text-red-300 hover:bg-red-500/15 transition-colors"
                  title={t('timeline.deletePreset')}
                  aria-label={t('timeline.deletePreset')}
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleSavePreset} className="flex items-center gap-1">
            <input aria-label={t('timeline.presetName')}
              type="text"
              maxLength={18}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder={t('timeline.savePresetPlaceholder')}
              className="w-24 px-2 py-0.5 rounded-md bg-black border border-white/15 focus:border-sky-400 font-mono text-[10px] text-white placeholder:text-glyph-muted focus:outline-none"
            />
            <button
              type="submit"
              disabled={!nameInput.trim()}
              className="p-1 rounded-md bg-white/10 hover:bg-sky-500/30 disabled:opacity-30 text-sky-200 transition-colors"
              title={t('timeline.savePreset')}
              aria-label={t('timeline.savePreset')}
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>

      {/* Expanded Multi-Track Panel (remaining 109px = 21px ruler + 4 x 22px tracks) */}
      {expanded && (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Track Headers Column */}
          <div className="w-48 shrink-0 border-r border-white/10 bg-[#070910] flex flex-col">
            {/* Ruler Header Cell */}
            <div className="h-[21px] px-2.5 border-b border-white/[0.08] flex items-center justify-between font-mono text-[9px] uppercase tracking-wider text-glyph-muted">
              <span className="truncate">{config.scene.replace('_', ' ')}</span>
              <span className="text-sky-300/80 tabular-nums">
                P{Math.round((orbit.pitch * 180) / Math.PI)}°
              </span>
            </div>

            {/* 4 Track Label Rows with Per-Lane + Keyframe Buttons */}
            <div className="flex-1 grid grid-rows-4">
              {tracks.map((track) => (
                <div
                  key={track.id}
                  className="px-2 border-b border-white/[0.05] last:border-b-0 flex items-center justify-between gap-1"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {track.icon}
                    <span className="font-mono text-[9.5px] text-white/80 truncate">
                      {track.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {track.id === 'palette' ? (
                      <div className="flex items-center gap-0.5 shrink-0">
                        {config.colors.map((hex, i) => (
                          <span
                            key={`dot-${i}`}
                            className="w-2 h-2 rounded-full border border-white/25"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    ) : (
                      <span className="font-mono text-[8.5px] text-glyph-muted tabular-nums shrink-0">
                        {track.readout}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onAddKeyframe?.(track.id)}
                      className={`w-4 h-4 rounded flex items-center justify-center bg-white/[0.04] border border-white/10 text-white/55 transition-colors cursor-pointer shrink-0 ${track.addBtnClass}`}
                      title={t('timeline.addTrackKf', { track: track.shortLabel })}
                      aria-label={`Add ${track.shortLabel} keyframe`}
                    >
                      <Plus className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Scrubbable Ruler + 4 Visual Lanes */}
          <div
            ref={trackAreaRef}
            onPointerDown={(e) => handleTrackPointerDown(e, trackAreaRef)}
            onPointerMove={(e) => handleTrackPointerMove(e, trackAreaRef)}
            onPointerUp={handleTrackPointerUp}
            onPointerCancel={handleTrackPointerUp}
            className="flex-1 min-w-0 relative flex flex-col cursor-ew-resize bg-[#030407]"
          >
            {/* Scrubbable Time Ruler */}
            <div className="h-[21px] border-b border-white/10 bg-[#080b14] relative overflow-hidden">
              {spectrumBars && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-end gap-[3px] px-1 opacity-30"
                >
                  {spectrumBars.map((level, idx) => (
                    <div
                      key={`ruler-spec-${idx}`}
                      style={{ height: `${Math.round(level * 100)}%` }}
                      className="flex-1 rounded-t-[2px] bg-gradient-to-t from-sky-400/75 via-blue-400/65 to-purple-500/80 transition-[height] duration-75"
                    />
                  ))}
                </div>
              )}

              {rulerTicks.map((tick, idx) => (
                <div
                  key={`tick-${idx}`}
                  style={{ left: `${tick.pct}%` }}
                  className="pointer-events-none absolute top-0 bottom-0"
                >
                  <div
                    className={`w-px ${
                      tick.major ? 'h-2.5 bg-white/30' : 'h-1.5 bg-white/12'
                    }`}
                  />
                  {tick.major && tick.pct < 96 && (
                    <span className="absolute top-1.5 left-1 font-mono text-[8.5px] text-glyph-muted tabular-nums">
                      {Number.isInteger(tick.time) ? `${tick.time}s` : `${tick.time.toFixed(1)}s`}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* 4 Visual Track Lanes (Independent Track Keyframes) */}
            <div className="flex-1 grid grid-rows-4 relative">
              {tracks.map((track) => {
                const trackSpan = keyframeSpanByTrack[track.id];
                const laneKeyframes = sortedKeyframes.filter((kf) =>
                  keyframeAppliesToTrack(kf, track.id)
                );

                return (
                  <div
                    key={track.id}
                    className="relative border-b border-white/[0.05] last:border-b-0 flex items-center"
                  >
                    {/* Background interpolation rail */}
                    {track.id === 'palette' ? (
                      <div
                        className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 opacity-60"
                        style={{ background: paletteTrackGradient }}
                      />
                    ) : (
                      trackSpan && (
                        <div
                          style={{
                            left: `${trackSpan.left}%`,
                            width: `${trackSpan.width}%`,
                          }}
                          className={`absolute top-1/2 -translate-y-1/2 h-[2px] rounded-full ${track.lineClass}`}
                        />
                      )
                    )}

                    {/* Draggable Diamond Keyframe Markers (scoped to this track lane) */}
                    {laneKeyframes.map((kf) => {
                      const leftPct = clamp((kf.time / safeDuration) * 100, 0, 100);
                      const isSelected = kf.id === activeSelectedId;
                      const isDragging = kf.id === draggingKfId;
                      const paletteBg =
                        track.id === 'palette'
                          ? kf.values.colors[1] || kf.values.colors[2] || '#38bdf8'
                          : undefined;

                      return (
                        <button
                          key={`${track.id}-${kf.id}`}
                          type="button"
                          aria-label={t('timeline.kfOnTrack', { label: kf.label, track: track.id, time: formatTime(kf.time) })}
                          aria-pressed={isSelected}
                          aria-keyshortcuts="ArrowLeft ArrowRight Delete"
                          onKeyDown={(e) => handleKeyframeKeyDown(e, kf)}
                          onClick={(e) => handleKeyframeKeyClick(e, kf)}
                          onPointerDown={(e) => handleKeyframePointerDown(e, kf, trackAreaRef)}
                          onPointerMove={(e) => handleKeyframePointerMove(e, kf)}
                          onPointerUp={(e) => handleKeyframePointerUp(e, kf)}
                          onPointerCancel={(e) => handleKeyframePointerUp(e, kf)}
                          style={{
                            left: `${leftPct}%`,
                            backgroundColor: paletteBg,
                          }}
                          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border transition-transform ${
                            isDragging ? 'cursor-grabbing scale-135' : 'cursor-grab'
                          } ${
                            isSelected
                              ? `${track.selectedClass} scale-125 z-20`
                              : `${track.diamondClass} opacity-85 hover:opacity-100 hover:scale-125 z-10`
                          }`}
                          title={track.tooltipFor(kf)}
                        />
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Draggable Playhead Indicator spanning Ruler + all 4 Tracks */}
            <div
              style={{ left: `${playheadPct}%` }}
              className="pointer-events-none absolute top-0 bottom-0 -translate-x-1/2 z-30 flex flex-col items-center"
            >
              {/* Playhead Cap on Ruler */}
              <div className="w-2.5 h-2.5 bg-sky-400 border border-white rotate-45 -mt-1 shadow-[0_0_10px_rgba(56,189,248,0.95)]" />
              {/* Vertical Playhead Line */}
              <div className="w-[1.5px] flex-1 bg-sky-400/90 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
            </div>
          </div>
        </div>
      )}
    </footer>
  );
};

interface TimelineTransportControlsProps {
  expanded: boolean;
  keyframeCount: number;
  playingTimeline: boolean;
  currentTime: number;
  onToggleExpanded: () => void;
  onTogglePlay: () => void;
}

const TimelineTransportControls: React.FC<TimelineTransportControlsProps> = ({
  expanded,
  keyframeCount,
  playingTimeline,
  currentTime,
  onToggleExpanded,
  onTogglePlay,
}) => {
  const { t } = useI18n();
  return (
    <>
      <button
        type="button"
        onClick={onToggleExpanded}
        className={`px-2 py-1 rounded-md border font-mono text-[10px] flex items-center gap-1 transition-colors ${
          expanded
            ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
            : 'bg-white/[0.05] border-white/10 text-white/75 hover:text-white hover:border-white/20'
        }`}
        title={expanded ? t('timeline.collapse') : t('timeline.expand')}
        aria-expanded={expanded}
      >
        {expanded ? (
          <ChevronDown className="w-3 h-3" />
        ) : (
          <ChevronUp className="w-3 h-3" />
        )}
        <span>Tracks</span>
        <span className="px-1 rounded bg-white/10 text-[9px] text-sky-300">
          {keyframeCount}
        </span>
      </button>

      <button
        type="button"
        onClick={onTogglePlay}
        className={`px-2 py-1 rounded-md border font-mono text-[10px] flex items-center gap-1 transition-all ${
          playingTimeline
            ? 'bg-gradient-to-r from-sky-500/30 to-purple-500/30 border-sky-400/60 text-white shadow-[0_0_12px_rgba(56,189,248,0.25)]'
            : 'bg-white/[0.05] border-white/10 text-white/80 hover:text-white'
        }`}
        title={playingTimeline ? t('timeline.pause') : t('timeline.play')}
        aria-label={`${playingTimeline ? t('timeline.pause') : t('timeline.play')} ${formatTime(currentTime)}`}
      >
        {playingTimeline ? (
          <Pause className="w-2.5 h-2.5 fill-current" />
        ) : (
          <Play className="w-2.5 h-2.5 fill-current" />
        )}
        <span className="tabular-nums">{formatTime(currentTime)}</span>
      </button>
    </>
  );
};


