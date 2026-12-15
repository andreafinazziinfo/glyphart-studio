import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignLeft,
  ArrowLeft,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FolderOpen,
  Play,
  Power,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import { DEFAULT_GLSL_SHADER } from '../data/presets';
import { GLSL_STARTER_PRESETS, GlslStarterPreset } from '../data/templates';
import { logger } from '../utils/logger';
import { runAsync } from '../utils/asyncHandler';
import { useI18n } from '../i18n/i18n';
import { dataText } from '../i18n/dataText';
import type { PlainMessageKey } from '../i18n/types';

const log = logger.scope('glsl');

export interface GlslLabEditorProps {
  code: string;
  enabled: boolean;
  compileError: { error: string; line: number | null } | null;
  onChangeCode: (code: string) => void;
  onToggleEnabled: (enabled: boolean) => void;
  onCompileNow: (code: string) => void;
  onBackToStudio: () => void;
  onUniformChange?: (uniforms: Record<string, number>) => void;
}

interface GlslSnippet {
  id: string;
  label: string;
  /** Overrides `label` with a translated text (`label` stays the code-like default). */
  labelKey?: PlainMessageKey;
  hint: PlainMessageKey;
  insert: string;
  kind: 'uniform' | 'helper';
}

interface GlslSliderParam {
  lineIndex: number;
  name: string;
  value: number;
  min: number;
  max: number;
  step: number;
  isInteger: boolean;
}

const UNIFORM_AND_SNIPPET_CHIPS: GlslSnippet[] = [
  {
    id: 'u_time',
    label: 'iTime',
    hint: 'glsl.chip.u_time',
    insert: 'iTime',
    kind: 'uniform',
  },
  {
    id: 'u_res',
    label: 'iResolution',
    hint: 'glsl.chip.u_res',
    insert: 'iResolution.xy',
    kind: 'uniform',
  },
  {
    id: 'u_mouse',
    label: 'iMouse',
    hint: 'glsl.chip.u_mouse',
    insert: 'iMouse.xy',
    kind: 'uniform',
  },
  {
    id: 'u_audio',
    label: 'u_audio',
    hint: 'glsl.chip.u_audio',
    insert: 'u_audio',
    kind: 'uniform',
  },
  {
    id: 'u_frame',
    label: 'iFrame',
    hint: 'glsl.chip.u_frame',
    insert: 'iFrame',
    kind: 'uniform',
  },
  {
    id: 'u_main',
    label: 'mainImage',
    hint: 'glsl.chip.u_main',
    insert:
      'void mainImage(out vec4 fragColor, in vec2 fragCoord) {\n  vec2 uv = (fragCoord - 0.5 * iResolution.xy) / min(iResolution.x, iResolution.y);\n  fragColor = vec4(vec3(0.5 + 0.5 * sin(iTime + length(uv) * 8.0)), 1.0);\n}\n',
    kind: 'uniform',
  },
  {
    id: 'h_uv',
    label: '+ UV Centrate',
    labelKey: 'glsl.chip.uvLabel',
    hint: 'glsl.chip.h_uv',
    insert: 'vec2 uv = (fragCoord - 0.5 * iResolution.xy) / min(iResolution.x, iResolution.y);\n',
    kind: 'helper',
  },
  {
    id: 'h_rot',
    label: '+ Rot 2D',
    hint: 'glsl.chip.h_rot',
    insert:
      'float a = iTime * 0.6;\nfloat ca = cos(a), sa = sin(a);\nuv = vec2(uv.x * ca - uv.y * sa, uv.x * sa + uv.y * ca);\n',
    kind: 'helper',
  },
  {
    id: 'h_circle',
    label: '+ Glow Ring',
    hint: 'glsl.chip.h_circle',
    insert: 'float ring = exp(-abs(length(uv) - 0.32) * 24.0);\n',
    kind: 'helper',
  },
  {
    id: 'h_mouse',
    label: '+ Mouse Offset',
    hint: 'glsl.chip.h_mouse',
    insert: 'vec2 m = (iMouse.xy / max(iResolution.xy, vec2(1.0)) - 0.5) * 1.2;\n',
    kind: 'helper',
  },
  {
    id: 'h_palette',
    label: '+ Neon Mix',
    hint: 'glsl.chip.h_palette',
    insert:
      'vec3 col = mix(vec3(0.12, 0.72, 1.0), vec3(0.68, 0.34, 0.98), 0.5 + 0.5 * sin(iTime + uv.x * 4.0));\n',
    kind: 'helper',
  },
];

const LINE_HEIGHT_PX = 21;
const EDITOR_PAD_TOP_PX = 12;

const GLSL_KEYWORDS = new Set([
  'void',
  'return',
  'for',
  'if',
  'else',
  'const',
  'in',
  'out',
  'inout',
  'uniform',
  'varying',
  'break',
  'continue',
  'struct',
  'while',
  'do',
  'discard',
  'precision',
  'highp',
  'mediump',
  'lowp',
  'attribute',
  'true',
  'false',
]);

const GLSL_TYPES = new Set([
  'float',
  'int',
  'bool',
  'vec2',
  'vec3',
  'vec4',
  'mat2',
  'mat3',
  'mat4',
  'sampler2D',
  'ivec2',
  'ivec3',
  'ivec4',
  'bvec2',
  'bvec3',
  'bvec4',
  'samplerCube',
]);

const GLSL_UNIFORMS = new Set(['iTime', 'iResolution', 'iMouse', 'u_audio', 'iFrame', 'vUv']);

const GLSL_BUILTINS = new Set([
  'sin',
  'cos',
  'tan',
  'pow',
  'max',
  'min',
  'clamp',
  'mix',
  'smoothstep',
  'length',
  'dot',
  'normalize',
  'fract',
  'floor',
  'abs',
  'exp',
  'atan',
  'mod',
  'reflect',
  'texture2D',
  'sqrt',
  'ceil',
  'sign',
  'step',
  'cross',
  'distance',
  'refract',
  'radians',
  'degrees',
  'asin',
  'acos',
  'exp2',
  'log',
  'log2',
  'inversesqrt',
]);

const GLSL_TOKEN_REGEX =
  /(\/\/.*$|\/\*[\s\S]*?(?:\*\/|$)|#[A-Za-z_][A-Za-z0-9_]*|[A-Za-z_][A-Za-z0-9_]*|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[uUfF]?)/g;

const SLIDER_DEFINE_REGEX =
  /^#define\s+([A-Z_][A-Z0-9_]*)\s+([-+]?\d*\.?\d+)\s*\/\/\s*@slider\s+([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)/;

const SLIDER_DEFINE_REPLACE_REGEX =
  /^(#define\s+[A-Z_][A-Z0-9_]*\s+)([-+]?\d*\.?\d+)(\s*\/\/\s*@slider\s+[-+]?\d*\.?\d+\s+[-+]?\d*\.?\d+.*)$/;

function highlightGlslLine(line: string): React.ReactNode[] {
  if (line.length === 0) {
    return [];
  }

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let tokenKey = 0;

  for (const match of line.matchAll(GLSL_TOKEN_REGEX)) {
    const token = match[0];
    const start = match.index ?? 0;

    if (start > lastIndex) {
      nodes.push(line.slice(lastIndex, start));
    }

    if (token.startsWith('//')) {
      const sliderIdx = token.indexOf('@slider');
      if (sliderIdx !== -1) {
        const before = token.slice(0, sliderIdx);
        const after = token.slice(sliderIdx + 7);
        nodes.push(
          <span key={tokenKey++} className="text-emerald-400/60">
            {before}
            <span className="text-amber-300/90">@slider</span>
            {after}
          </span>
        );
      } else {
        nodes.push(
          <span key={tokenKey++} className="text-emerald-400/60">
            {token}
          </span>
        );
      }
    } else if (token.startsWith('/*')) {
      nodes.push(
        <span key={tokenKey++} className="text-emerald-400/60">
          {token}
        </span>
      );
    } else if (token.startsWith('#')) {
      nodes.push(
        <span key={tokenKey++} className="text-amber-300">
          {token}
        </span>
      );
    } else if (/^[A-Za-z_]/.test(token)) {
      if (GLSL_UNIFORMS.has(token)) {
        nodes.push(
          <span key={tokenKey++} className="text-cyan-300 font-bold">
            {token}
          </span>
        );
      } else if (GLSL_KEYWORDS.has(token)) {
        nodes.push(
          <span key={tokenKey++} className="text-purple-400">
            {token}
          </span>
        );
      } else if (GLSL_TYPES.has(token)) {
        nodes.push(
          <span key={tokenKey++} className="text-sky-300">
            {token}
          </span>
        );
      } else if (GLSL_BUILTINS.has(token)) {
        nodes.push(
          <span key={tokenKey++} className="text-indigo-300">
            {token}
          </span>
        );
      } else {
        nodes.push(token);
      }
    } else {
      nodes.push(
        <span key={tokenKey++} className="text-rose-300">
          {token}
        </span>
      );
    }

    lastIndex = start + token.length;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }

  return nodes;
}

function parseGlslSliders(lines: string[]): GlslSliderParam[] {
  const params: GlslSliderParam[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = SLIDER_DEFINE_REGEX.exec(lines[i]);
    if (!match) continue;
    const [, name, rawVal, rawMin, rawMax] = match;
    const value = Number.parseFloat(rawVal);
    const parsedMin = Number.parseFloat(rawMin);
    const parsedMax = Number.parseFloat(rawMax);
    if (!Number.isFinite(value) || !Number.isFinite(parsedMin) || !Number.isFinite(parsedMax)) {
      continue;
    }
    const min = Math.min(parsedMin, parsedMax);
    const max = Math.max(parsedMin, parsedMax);
    if (min === max) continue;
    const isInteger = !rawVal.includes('.') && !rawMin.includes('.') && !rawMax.includes('.');
    const span = max - min;
    const step = isInteger ? 1 : span <= 20 ? 0.01 : span <= 200 ? 0.1 : 1;
    params.push({
      lineIndex: i,
      name,
      value: Math.min(max, Math.max(min, value)),
      min,
      max,
      step,
      isInteger,
    });
  }
  return params;
}

function extractSliderUniformMap(source: string): Record<string, number> {
  const params = parseGlslSliders(source.split('\n'));
  const map: Record<string, number> = {};
  for (const p of params) {
    map[p.name] = p.value;
  }
  return map;
}

function formatGlslSliderValue(value: number, isInteger: boolean): string {
  const clean = Math.abs(value) < 1e-6 ? 0 : value;
  if (isInteger) {
    return String(Math.round(clean));
  }
  const fixed = clean
    .toFixed(2)
    .replace(/(\.\d*?[1-9])0+$/, '$1')
    .replace(/\.00$/, '.0');
  return fixed.includes('.') ? fixed : `${fixed}.0`;
}

function formatGlslCode(source: string): string {
  const normalized = source.replace(/\r\n?/g, '\n').replace(/\t/g, '  ');
  const lines = normalized.split('\n').map((line) => line.replace(/[ \t]+$/g, ''));
  return lines.join('\n').trimEnd();
}

export const GlslLabEditor: React.FC<GlslLabEditorProps> = ({
  code,
  enabled,
  compileError,
  onChangeCode,
  onToggleEnabled,
  onCompileNow,
  onBackToStudio,
  onUniformChange,
}) => {
  const { t, locale } = useI18n();
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });
  const [selectedPresetId, setSelectedPresetId] = useState<string>('plasma_rings');
  const [liveUniformState, setLiveUniformState] = useState<{
    codeSnapshot: string;
    values: Record<string, number>;
  }>(() => ({ codeSnapshot: code, values: {} }));

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const highlightLayerRef = useRef<HTMLDivElement | null>(null);
  const syntaxLayerRef = useRef<HTMLPreElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const resetConfirmTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      if (resetConfirmTimerRef.current !== null) {
        window.clearTimeout(resetConfirmTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setActionToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setActionToast(null);
    }, 1800);
  }, []);

  const cancelResetConfirm = useCallback(() => {
    if (resetConfirmTimerRef.current !== null) {
      window.clearTimeout(resetConfirmTimerRef.current);
      resetConfirmTimerRef.current = null;
    }
    setConfirmReset(false);
  }, []);

  const scheduleAutoCompile = useCallback(
    (nextCode: string, delayMs = 420) => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        onCompileNow(nextCode);
      }, delayMs);
    },
    [onCompileNow]
  );

  const triggerImmediateCompile = useCallback(
    (targetCode: string) => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      onCompileNow(targetCode);
    },
    [onCompileNow]
  );

  const lines = useMemo(() => code.split('\n'), [code]);

  const highlightedLines = useMemo(
    () => lines.map((line) => highlightGlslLine(line)),
    [lines]
  );

  const sliderParams = useMemo(() => parseGlslSliders(lines), [lines]);

  const liveUniforms = useMemo<Record<string, number>>(() => {
    const isSynced = liveUniformState.codeSnapshot === code;
    const map: Record<string, number> = {};
    for (const param of sliderParams) {
      const override = isSynced ? liveUniformState.values[param.name] : undefined;
      map[param.name] =
        override !== undefined && Number.isFinite(override)
          ? Math.min(param.max, Math.max(param.min, override))
          : param.value;
    }
    return map;
  }, [code, liveUniformState, sliderParams]);

  const hasUnbakedUniforms = useMemo(() => {
    if (!onUniformChange) return false;
    return sliderParams.some((param) => {
      const currentVal = liveUniforms[param.name] ?? param.value;
      return Math.abs(currentVal - param.value) > 1e-5;
    });
  }, [liveUniforms, onUniformChange, sliderParams]);

  const activePresetId = useMemo(() => {
    const trimmed = code.trim();
    const matched = GLSL_STARTER_PRESETS.find((preset) => preset.code.trim() === trimmed);
    return matched ? matched.id : null;
  }, [code]);

  const errorLineNumber =
    compileError && compileError.line !== null && compileError.line > 0
      ? Math.min(compileError.line, Math.max(lines.length, 1))
      : null;

  const syncScrollPositions = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
    if (highlightLayerRef.current) {
      highlightLayerRef.current.scrollTop = ta.scrollTop;
    }
    if (syntaxLayerRef.current) {
      syntaxLayerRef.current.scrollTop = ta.scrollTop;
      syntaxLayerRef.current.scrollLeft = ta.scrollLeft;
    }
  }, []);

  const updateCursorMetrics = useCallback((target: HTMLTextAreaElement) => {
    const pos = target.selectionStart ?? 0;
    const before = target.value.slice(0, pos);
    const parts = before.split('\n');
    setCursorPos({
      line: parts.length,
      col: parts[parts.length - 1].length + 1,
    });
  }, []);

  const handleCodeChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextCode = e.target.value;
    if (confirmReset) {
      cancelResetConfirm();
    }
    onChangeCode(nextCode);
    if (onUniformChange) {
      onUniformChange(extractSliderUniformMap(nextCode));
    }
    updateCursorMetrics(e.target);
    scheduleAutoCompile(nextCode);
    syncScrollPositions();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!enabled) {
        onToggleEnabled(true);
      }
      triggerImmediateCompile(code);
      showToast(t('glsl.compiled'));
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;

      if (e.shiftKey) {
        const lineStart = code.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
        const linePrefix = code.slice(lineStart, lineStart + 2);
        const removeCount = linePrefix === '  ' ? 2 : linePrefix.startsWith(' ') ? 1 : 0;
        if (removeCount > 0) {
          const nextCode = code.slice(0, lineStart) + code.slice(lineStart + removeCount);
          onChangeCode(nextCode);
          scheduleAutoCompile(nextCode);
          window.requestAnimationFrame(() => {
            if (!textareaRef.current) return;
            const nextStart = Math.max(lineStart, start - removeCount);
            const nextEnd = Math.max(lineStart, end - removeCount);
            textareaRef.current.setSelectionRange(nextStart, nextEnd);
            updateCursorMetrics(textareaRef.current);
            syncScrollPositions();
          });
        }
        return;
      }

      const nextCode = `${code.slice(0, start)}  ${code.slice(end)}`;
      onChangeCode(nextCode);
      scheduleAutoCompile(nextCode);
      window.requestAnimationFrame(() => {
        if (!textareaRef.current) return;
        const nextCaret = start + 2;
        textareaRef.current.setSelectionRange(nextCaret, nextCaret);
        updateCursorMetrics(textareaRef.current);
        syncScrollPositions();
      });
    }
  };

  const handleSelectPreset = (preset: GlslStarterPreset) => {
    cancelResetConfirm();
    setSelectedPresetId(preset.id);
    onChangeCode(preset.code);
    if (onUniformChange) {
      onUniformChange(extractSliderUniformMap(preset.code));
    }
    if (!enabled) {
      onToggleEnabled(true);
    }
    triggerImmediateCompile(preset.code);
    showToast(t('glsl.presetToast', { name: preset.name }));
  };

  const handleInsertSnippet = (snippet: GlslSnippet) => {
    cancelResetConfirm();
    const ta = textareaRef.current;
    const start = ta ? ta.selectionStart : code.length;
    const end = ta ? ta.selectionEnd : code.length;
    const nextCode = `${code.slice(0, start)}${snippet.insert}${code.slice(end)}`;
    onChangeCode(nextCode);
    scheduleAutoCompile(nextCode);
    window.requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      const nextCaret = start + snippet.insert.length;
      textareaRef.current.setSelectionRange(nextCaret, nextCaret);
      updateCursorMetrics(textareaRef.current);
      syncScrollPositions();
    });
  };

  const handleInsertSliderDirective = () => {
    cancelResetConfirm();
    const existingNames = new Set(
      lines
        .map((line) => /^#define\s+([A-Z_][A-Z0-9_]*)\b/.exec(line)?.[1])
        .filter((name): name is string => Boolean(name))
    );
    let macroName = 'SPEED';
    if (existingNames.has(macroName)) {
      let suffix = 2;
      while (existingNames.has(`SPEED_${suffix}`)) {
        suffix += 1;
      }
      macroName = `SPEED_${suffix}`;
    }
    const directive = `#define ${macroName} 1.0 // @slider 0.1 4.0\n`;
    const nextCode = `${directive}${code}`;
    onChangeCode(nextCode);
    if (onUniformChange) {
      onUniformChange(extractSliderUniformMap(nextCode));
    }
    scheduleAutoCompile(nextCode);
    showToast(t('glsl.sliderAdded', { name: macroName }));
    window.requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(0, directive.length - 1);
      textareaRef.current.scrollTop = 0;
      updateCursorMetrics(textareaRef.current);
      syncScrollPositions();
    });
  };

  const handleSliderChange = (param: GlslSliderParam, nextValue: number) => {
    const clamped = Math.min(param.max, Math.max(param.min, nextValue));
    const cleanValue = param.isInteger ? Math.round(clamped) : clamped;

    if (onUniformChange) {
      const nextUniforms: Record<string, number> = {
        ...liveUniforms,
        [param.name]: cleanValue,
      };
      setLiveUniformState({ codeSnapshot: code, values: nextUniforms });
      onUniformChange(nextUniforms);
      return;
    }

    const nextLines = code.split('\n');
    const currentLine = nextLines[param.lineIndex];
    if (currentLine === undefined) return;
    const formattedValue = formatGlslSliderValue(cleanValue, param.isInteger);
    nextLines[param.lineIndex] = currentLine.replace(
      SLIDER_DEFINE_REPLACE_REGEX,
      `$1${formattedValue}$3`
    );
    const nextCode = nextLines.join('\n');
    onChangeCode(nextCode);
    scheduleAutoCompile(nextCode, 140);
  };

  const handleBakeUniformsToCode = () => {
    if (sliderParams.length === 0) return;
    cancelResetConfirm();
    const nextLines = code.split('\n');
    let changed = false;

    for (const param of sliderParams) {
      const currentLine = nextLines[param.lineIndex];
      if (currentLine === undefined) continue;
      const liveVal = liveUniforms[param.name] ?? param.value;
      const formattedValue = formatGlslSliderValue(liveVal, param.isInteger);
      const replaced = currentLine.replace(
        SLIDER_DEFINE_REPLACE_REGEX,
        `$1${formattedValue}$3`
      );
      if (replaced !== currentLine) {
        nextLines[param.lineIndex] = replaced;
        changed = true;
      }
    }

    if (!changed) {
      showToast(t('glsl.valuesInCode'));
      return;
    }

    const nextCode = nextLines.join('\n');
    const bakedMap = { ...liveUniforms };
    setLiveUniformState({ codeSnapshot: nextCode, values: bakedMap });
    onChangeCode(nextCode);
    onUniformChange?.(bakedMap);
    triggerImmediateCompile(nextCode);
    showToast(t('glsl.baked'));
  };

  const handleFormatCode = () => {
    cancelResetConfirm();
    const formatted = formatGlslCode(code);
    if (formatted !== code) {
      onChangeCode(formatted);
      triggerImmediateCompile(formatted);
      showToast(t('glsl.formatted'));
      return;
    }
    showToast(t('glsl.alreadyFormatted'));
  };

  const handleResetClick = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      if (resetConfirmTimerRef.current !== null) {
        window.clearTimeout(resetConfirmTimerRef.current);
      }
      resetConfirmTimerRef.current = window.setTimeout(() => {
        resetConfirmTimerRef.current = null;
        setConfirmReset(false);
      }, 3500);
      return;
    }

    cancelResetConfirm();
    const targetPreset =
      GLSL_STARTER_PRESETS.find((p) => p.id === selectedPresetId) ?? GLSL_STARTER_PRESETS[0];
    const resetCode = targetPreset ? targetPreset.code : DEFAULT_GLSL_SHADER;
    onChangeCode(resetCode);
    if (onUniformChange) {
      onUniformChange(extractSliderUniformMap(resetCode));
    }
    triggerImmediateCompile(resetCode);
    showToast(t('glsl.restored'));
  };

  const handleSaveGlslFile = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'glyphart_shader.glsl';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(t('glsl.saved'));
  };

  const handleLoadGlslFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      cancelResetConfirm();
      onChangeCode(content);
      if (onUniformChange) {
        onUniformChange(extractSliderUniformMap(content));
      }
      if (!enabled) {
        onToggleEnabled(true);
      }
      triggerImmediateCompile(content);
      showToast(t('glsl.loaded', { name: file.name }));
      window.requestAnimationFrame(() => {
        if (!textareaRef.current) return;
        textareaRef.current.scrollTop = 0;
        textareaRef.current.scrollLeft = 0;
        textareaRef.current.setSelectionRange(0, 0);
        updateCursorMetrics(textareaRef.current);
        syncScrollPositions();
      });
    } catch (err) {
      log.warn('Reading .glsl file failed', err);
      showToast(t('glsl.readError'));
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch (err) {
      // Async Clipboard API denied/unavailable: fall back to the legacy execCommand path below.
      log.debug('navigator.clipboard unavailable, using execCommand fallback', err);
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      copiedTimerRef.current = null;
      setCopied(false);
    }, 1800);
  };

  const handleJumpToErrorLine = () => {
    if (!errorLineNumber || !textareaRef.current) return;
    const ta = textareaRef.current;
    let offset = 0;
    for (let i = 0; i < errorLineNumber - 1 && i < lines.length; i += 1) {
      offset += lines[i].length + 1;
    }
    ta.focus();
    ta.setSelectionRange(offset, offset);
    ta.scrollTop = Math.max(0, (errorLineNumber - 4) * LINE_HEIGHT_PX);
    syncScrollPositions();
    updateCursorMetrics(ta);
  };

  return (
    <section
      aria-label="Live GLSL Shadertoy Lab"
      className="w-full h-full flex flex-col bg-[#07070c]/95 border-r border-white/10 text-white overflow-hidden"
    >
      {/* Hidden File Input for Loading Local .glsl / .frag Shaders */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glsl,.frag,.fs,.txt"
        onChange={(e) => runAsync(handleLoadGlslFile(e), 'loadGlslFile')}
        className="hidden"
        aria-hidden="true"
      />

      {/* Top Bar */}
      <div className="px-3.5 py-2.5 bg-[#050507] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToStudio}
            className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 text-[11px] font-medium text-white/75 hover:text-white flex items-center gap-1.5 transition-colors"
            title={t('glsl.backToStudio')}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Studio</span>
          </button>

          <div className="flex items-center gap-2 min-w-0 pl-1">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500/25 to-purple-500/25 border border-sky-400/35 flex items-center justify-center shrink-0">
              <Code2 className="w-3.5 h-3.5 text-sky-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs font-semibold text-white tracking-tight truncate flex items-center gap-1.5">
                <span>Live GLSL Lab</span>
                <span className="px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-400/30 text-[9px] font-mono text-purple-200 uppercase">
                  Shadertoy
                </span>
              </h2>
              <p className="text-[10px] font-mono text-glyph-muted truncate">
                WebGL1 ES 1.00 → ASCII / VFX Pipeline
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => {
              const nextEnabled = !enabled;
              onToggleEnabled(nextEnabled);
              if (nextEnabled) {
                triggerImmediateCompile(code);
              }
            }}
            aria-pressed={enabled}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-all flex items-center gap-1.5 ${
              enabled
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-100 shadow-[0_0_16px_rgba(56,189,248,0.22)]'
                : 'bg-white/[0.04] border-white/10 text-white/60 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <Power className={`w-3.5 h-3.5 ${enabled ? 'text-sky-300' : 'text-glyph-muted'}`} />
            <span>{t('glsl.enableCustom')}</span>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                enabled ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-white/25'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              if (!enabled) onToggleEnabled(true);
              triggerImmediateCompile(code);
              showToast(t('glsl.compiled'));
            }}
            className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-sky-500/25 to-purple-500/25 hover:from-sky-500/35 hover:to-purple-500/35 border border-sky-400/40 text-[11px] font-medium text-white flex items-center gap-1.5 transition-all"
            title={t('glsl.compileNow')}
          >
            <Play className="w-3 h-3 text-sky-300 fill-sky-300/60" />
            <span>{t('glsl.compile')}</span>
          </button>

          <button
            type="button"
            onClick={handleFormatCode}
            className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 text-[11px] font-medium text-white/75 hover:text-white flex items-center gap-1.5 transition-colors"
            title={t('glsl.formatHint')}
          >
            <AlignLeft className="w-3.5 h-3.5 text-white/60" />
            <span>{t('glsl.format')}</span>
          </button>

          <button
            type="button"
            onClick={handleResetClick}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-all ${
              confirmReset
                ? 'bg-rose-500/25 hover:bg-rose-500/35 border-rose-400/60 text-rose-100 shadow-[0_0_14px_rgba(244,63,94,0.22)]'
                : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-white/75 hover:text-white'
            }`}
            title={
              confirmReset
                ? t('glsl.resetConfirm')
                : t('glsl.resetHint')
            }
          >
            <RotateCcw
              className={`w-3.5 h-3.5 ${confirmReset ? 'text-rose-300' : 'text-white/60'}`}
            />
            <span>{confirmReset ? t('glsl.sure') : 'Reset'}</span>
          </button>

          <button
            type="button"
            onClick={handleSaveGlslFile}
            className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 text-[11px] font-medium text-white/75 hover:text-white flex items-center gap-1.5 transition-colors"
            title={t('glsl.saveHint')}
          >
            <Download className="w-3.5 h-3.5 text-white/60" />
            <span>{t('glsl.saveGlsl')}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 text-[11px] font-medium text-white/75 hover:text-white flex items-center gap-1.5 transition-colors"
            title={t('glsl.openHint')}
          >
            <FolderOpen className="w-3.5 h-3.5 text-white/60" />
            <span>{t('glsl.openGlsl')}</span>
          </button>

          <button
            type="button"
            onClick={() => runAsync(handleCopyCode(), 'copyGlslCode')}
            className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 text-[11px] font-medium text-white/75 hover:text-white flex items-center gap-1.5 transition-colors"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-300" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-white/60" />
            )}
            <span>{copied ? t('glsl.copied') : t('glsl.copy')}</span>
          </button>
        </div>
      </div>

      {/* 5 Starter Presets Strip */}
      <div className="px-3.5 py-2 bg-[#0a0a0f] border-b border-white/10 flex items-center gap-2 overflow-x-auto studio-scroll">
        <span className="text-[10px] font-mono uppercase tracking-wider text-glyph-muted shrink-0 flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-purple-300" />
          Starter:
        </span>
        <div className="flex items-center gap-1.5">
          {GLSL_STARTER_PRESETS.map((preset) => {
            const isCurrent = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                title={dataText('glsl', preset.id, 'description', preset.description, locale)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-all border flex items-center gap-1.5 ${
                  isCurrent
                    ? 'bg-purple-500/20 border-purple-400/50 text-white shadow-[0_0_14px_rgba(168,85,247,0.2)]'
                    : 'bg-white/[0.03] border-white/10 text-white/65 hover:text-white hover:bg-white/[0.08] hover:border-white/20'
                }`}
              >
                <span>{preset.name}</span>
                <span
                  className={`text-[9px] font-mono px-1 rounded ${
                    isCurrent ? 'bg-purple-400/25 text-purple-200' : 'bg-white/5 text-glyph-muted'
                  }`}
                >
                  {preset.tag}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Uniforms Quick-Reference & Clickable Snippet Chips */}
      <div className="px-3.5 py-2 bg-[#06060b] border-b border-white/10 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-mono uppercase tracking-wider text-glyph-muted flex items-center gap-1 mr-0.5">
            <Terminal className="w-3 h-3 text-sky-400" />
            {t('glsl.insert')}
          </span>
          {UNIFORM_AND_SNIPPET_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => handleInsertSnippet(chip)}
              title={t(chip.hint)}
              className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono transition-colors border ${
                chip.kind === 'uniform'
                  ? 'bg-sky-500/12 hover:bg-sky-500/25 border-sky-400/30 text-sky-200'
                  : 'bg-white/[0.03] hover:bg-purple-500/20 border-white/10 hover:border-purple-400/35 text-white/65 hover:text-purple-100'
              }`}
            >
              {chip.labelKey ? t(chip.labelKey) : chip.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleInsertSliderDirective}
            title={t('glsl.sliderHint')}
            className="px-2 py-0.5 rounded-md text-[10.5px] font-mono transition-colors border bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/40 text-amber-200 flex items-center gap-1"
          >
            <SlidersHorizontal className="w-2.5 h-2.5 text-amber-300" />
            <span>+ @slider</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-[10px] font-mono text-glyph-muted">
          {actionToast && (
            <span role="status" className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/30 text-sky-200">
              {actionToast}
            </span>
          )}
          <span>
            {t('glsl.cursor', { line: cursorPos.line, col: cursorPos.col })}
          </span>
          <span className="text-glyph-muted">·</span>
          <span>{t('glsl.lines', { count: lines.length })}</span>
        </div>
      </div>

      {/* Auto-Generated Live #define @slider Controls Bar */}
      {sliderParams.length > 0 && (
        <GlslParametersBar
          sliderParams={sliderParams}
          liveUniforms={liveUniforms}
          hasLiveUniforms={Boolean(onUniformChange)}
          hasUnbakedUniforms={hasUnbakedUniforms}
          onBakeUniformsToCode={handleBakeUniformsToCode}
          onSliderChange={handleSliderChange}
        />
      )}

      {/* Monospace Code Editor with Real-Time GLSL Syntax Highlighting & Line Numbers Gutter */}
      <div className="relative flex-1 min-h-0 flex bg-[#050507] overflow-hidden">
        {/* Line Numbers Gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-12 shrink-0 bg-[#08080e] border-r border-white/10 overflow-hidden select-none text-right font-mono text-[12px]"
          style={{ paddingTop: `${EDITOR_PAD_TOP_PX}px`, paddingBottom: '36px' }}
        >
          {lines.map((_, idx) => {
            const lineNum = idx + 1;
            const isErrorLine = errorLineNumber === lineNum;
            const isCursorLine = cursorPos.line === lineNum;
            return (
              <div
                key={lineNum}
                style={{ height: `${LINE_HEIGHT_PX}px`, lineHeight: `${LINE_HEIGHT_PX}px` }}
                className={`pr-2.5 transition-colors ${
                  isErrorLine
                    ? 'bg-rose-500/25 text-rose-200 font-semibold border-r-2 border-rose-400'
                    : isCursorLine
                      ? 'text-sky-300/90 bg-white/[0.03]'
                      : 'text-glyph-muted'
                }`}
              >
                {lineNum}
              </div>
            );
          })}
        </div>

        {/* Editor Area + Error Line Backdrop + Synchronized Syntax Layer + Transparent Textarea */}
        <div className="relative flex-1 min-w-0 h-full overflow-hidden">
          {/* Layer 0: Error & Cursor Line Backdrop */}
          <div
            ref={highlightLayerRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
            style={{ paddingTop: `${EDITOR_PAD_TOP_PX}px`, paddingBottom: '36px' }}
          >
            {lines.map((_, idx) => {
              const lineNum = idx + 1;
              const isErrorLine = errorLineNumber === lineNum;
              const isCursorLine = cursorPos.line === lineNum;
              return (
                <div
                  key={lineNum}
                  style={{ height: `${LINE_HEIGHT_PX}px` }}
                  className={
                    isErrorLine
                      ? 'w-full bg-rose-500/18 border-l-2 border-rose-400/90'
                      : isCursorLine
                        ? 'w-full bg-white/[0.02]'
                        : 'w-full'
                  }
                />
              );
            })}
          </div>

          {/* Layer 1: Real-Time GLSL Syntax Highlighting Overlay */}
          <pre
            ref={syntaxLayerRef}
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 z-[5] m-0 p-0 overflow-hidden font-mono text-[12px] text-[#e6edf7] whitespace-pre"
            style={{
              lineHeight: `${LINE_HEIGHT_PX}px`,
              tabSize: 2,
              fontVariantLigatures: 'none',
            }}
          >
            <code
              className="block min-w-full w-max pl-3.5 pr-8 font-mono text-[12px]"
              style={{
                paddingTop: `${EDITOR_PAD_TOP_PX}px`,
                paddingBottom: '36px',
                lineHeight: `${LINE_HEIGHT_PX}px`,
                tabSize: 2,
                fontVariantLigatures: 'none',
              }}
            >
              {highlightedLines.map((nodes, idx) => (
                <span
                  key={idx}
                  className="block"
                  style={{ height: `${LINE_HEIGHT_PX}px`, lineHeight: `${LINE_HEIGHT_PX}px` }}
                >
                  {nodes.length > 0 ? nodes : '\u200B'}
                </span>
              ))}
            </code>
          </pre>

          {/* Layer 2: Transparent Interactive Textarea */}
          <textarea
            ref={textareaRef}
            value={code}
            onChange={handleCodeChange}
            onKeyDown={handleKeyDown}
            onScroll={syncScrollPositions}
            onClick={(e) => {
              updateCursorMetrics(e.currentTarget);
              syncScrollPositions();
            }}
            onKeyUp={(e) => {
              updateCursorMetrics(e.currentTarget);
              syncScrollPositions();
            }}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap="off"
            aria-label={t('glsl.editor')}
            style={{
              lineHeight: `${LINE_HEIGHT_PX}px`,
              paddingTop: `${EDITOR_PAD_TOP_PX}px`,
              paddingBottom: '24px',
              tabSize: 2,
              fontVariantLigatures: 'none',
            }}
            className="relative z-10 w-full h-full px-3.5 bg-transparent text-transparent caret-sky-300 selection:bg-sky-400/30 font-mono text-[12px] resize-none focus:outline-none overflow-auto studio-scroll select-text whitespace-pre"
          />
        </div>
      </div>

      {/* Status Footer */}
      <GlslStatusFooter
        compileError={compileError}
        errorLineNumber={errorLineNumber}
        enabled={enabled}
        onJumpToErrorLine={handleJumpToErrorLine}
      />
    </section>
  );
};

interface GlslStatusFooterProps {
  compileError: GlslLabEditorProps['compileError'];
  errorLineNumber: number | null;
  enabled: boolean;
  onJumpToErrorLine: () => void;
}

const GlslStatusFooter: React.FC<GlslStatusFooterProps> = ({
  compileError,
  errorLineNumber,
  enabled,
  onJumpToErrorLine,
}) => {
  const { t } = useI18n();
  if (compileError) {
    return (
      <div role="alert" className="px-3.5 py-2.5 bg-rose-950/55 border-t border-rose-500/40 text-rose-100 shrink-0">
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-200">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>{t('glsl.compileError')}</span>
            {errorLineNumber !== null && (
              <button
                type="button"
                onClick={onJumpToErrorLine}
                className="ml-1 px-2 py-0.5 rounded bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/50 text-[10px] font-mono text-rose-100 transition-colors"
                title={t('glsl.gotoError')}
              >
                {t('glsl.line', { line: errorLineNumber })}
              </button>
            )}
          </div>
          <span className="text-[10px] font-mono text-rose-300/75">
            {t('glsl.tabHint')}
          </span>
        </div>
        <pre tabIndex={0} aria-label={t('glsl.errorMessage')} className="font-mono text-[11px] leading-snug text-rose-200/95 whitespace-pre-wrap break-words max-h-24 overflow-y-auto studio-scroll">
          {compileError.error}
        </pre>
      </div>
    );
  }
  return (
    <div role="status" className="px-3.5 py-2 bg-[#050507] border-t border-emerald-500/25 flex items-center justify-between gap-2 flex-wrap shrink-0">
      <div className="flex items-center gap-2 text-[11px] font-mono text-emerald-300">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>{t('glsl.compiledOk')}</span>
        {!enabled && (
          <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] text-white/55">
            {t('glsl.paused')}
          </span>
        )}
      </div>
      <span className="text-[10px] font-mono text-glyph-muted">
        {t('glsl.autoCompile')}
      </span>
    </div>
  );
};

interface GlslParametersBarProps {
  sliderParams: GlslSliderParam[];
  liveUniforms: Record<string, number>;
  hasLiveUniforms: boolean;
  hasUnbakedUniforms: boolean;
  onBakeUniformsToCode: () => void;
  onSliderChange: (param: GlslSliderParam, nextValue: number) => void;
}

const GlslParametersBar: React.FC<GlslParametersBarProps> = ({
  sliderParams,
  liveUniforms,
  hasLiveUniforms,
  hasUnbakedUniforms,
  onBakeUniformsToCode,
  onSliderChange,
}) => {
  const { t } = useI18n();
  return (
    <div
      aria-label="Shader Parameters"
      className="px-3.5 py-2 bg-[#080810] border-b border-amber-400/20 shrink-0 max-h-32 overflow-y-auto studio-scroll"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono uppercase tracking-wider text-amber-200/85 flex items-center gap-1.5">
            <SlidersHorizontal className="w-3 h-3 text-amber-300" />
            <span>Shader Parameters (@slider)</span>
          </span>
          <span className="px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-400/30 text-[9px] font-mono text-amber-200">
            {sliderParams.length}
          </span>
          {hasLiveUniforms && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-[9px] font-mono text-emerald-200"
              title={t('glsl.liveUniformHint')}
            >
              <Zap className="w-2.5 h-2.5 text-emerald-300" />
              <span>Live Uniform (0ms)</span>
            </span>
          )}
        </div>

        {hasLiveUniforms && (
          <button
            type="button"
            onClick={onBakeUniformsToCode}
            title={t('glsl.bakeHint')}
            className={`px-2 py-0.5 rounded-md text-[10px] font-mono border flex items-center gap-1 transition-all ${
              hasUnbakedUniforms
                ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/55 text-amber-100 shadow-[0_0_10px_rgba(251,191,36,0.2)]'
                : 'bg-white/[0.04] hover:bg-white/10 border-white/15 text-white/65 hover:text-white'
            }`}
          >
            <Code2 className="w-2.5 h-2.5" />
            <span>Bake to Code</span>
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1.5">
        {sliderParams.map((param) => {
          const currentValue = liveUniforms[param.name] ?? param.value;
          const isModified = hasLiveUniforms && Math.abs(currentValue - param.value) > 1e-5;
          return (
            <label
              key={`${param.lineIndex}-${param.name}`}
              className={`flex items-center gap-2 min-w-0 rounded-md px-2 py-1 border transition-colors ${
                isModified
                  ? 'bg-emerald-500/[0.07] border-emerald-400/35'
                  : 'bg-white/[0.025] border-white/10'
              }`}
            >
              <span
                className="text-[10.5px] font-mono font-semibold text-amber-200 truncate max-w-[92px] shrink-0"
                title={`${param.name} [${param.min} .. ${param.max}]`}
              >
                {param.name}
              </span>
              <input
                type="range"
                min={param.min}
                max={param.max}
                step={param.step}
                value={currentValue}
                onChange={(e) => onSliderChange(param, Number.parseFloat(e.target.value))}
                aria-label={`${param.name} shader parameter`}
                aria-valuetext={formatGlslSliderValue(currentValue, param.isInteger)}
                className="studio-slider flex-1 min-w-[60px]"
              />
              <span className="text-[10.5px] font-mono text-sky-200 tabular-nums w-11 text-right shrink-0">
                {formatGlslSliderValue(currentValue, param.isInteger)}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
};

