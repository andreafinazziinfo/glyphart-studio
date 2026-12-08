import { useState } from 'react';
import type { BoxDrawStyle, CharCategory, PaintCell, PaintTool, ZoomOption } from './types';

/** View options of the editor canvas (do not change the document). */
export function useViewSettings() {
  const [zoom, setZoom] = useState<ZoomOption>(100);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [onionSkin, setOnionSkin] = useState<boolean>(true);
  const [onionColorTint, setOnionColorTint] = useState<boolean>(true);
  return { zoom, setZoom, showGrid, setShowGrid, onionSkin, setOnionSkin, onionColorTint, setOnionColorTint };
}

export type ViewSettings = ReturnType<typeof useViewSettings>;

/** Active tool and brush: glyph, FG / BG colours, box style and symmetry. */
export function useBrushSettings(palette: [string, string, string, string]) {
  const [tool, setTool] = useState<PaintTool>('brush');
  const [boxStyle, setBoxStyle] = useState<BoxDrawStyle>('single');
  const [symmetryX, setSymmetryX] = useState<boolean>(true);
  const [symmetryY, setSymmetryY] = useState<boolean>(false);
  const [charCategory, setCharCategory] = useState<CharCategory>('symbols');
  const [activeChar, setActiveChar] = useState<string>('#');
  const [customChar, setCustomChar] = useState<string>('#');
  const [activeColor, setActiveColor] = useState<string>(palette[1] || '#38bdf8');
  const [activeBgColor, setActiveBgColor] = useState<string>(''); // '' = transparent

  /** Picking a glyph or colour while on eraser / picker goes back to the brush. */
  const backToBrush = () => {
    if (tool === 'eraser' || tool === 'picker') setTool('brush');
  };

  const selectGlyph = (ch: string) => {
    setActiveChar(ch);
    setCustomChar(ch);
    backToBrush();
  };

  const selectFgColor = (hex: string) => {
    setActiveColor(hex);
    backToBrush();
  };

  const selectBgColor = (hex: string) => {
    setActiveBgColor(hex);
    backToBrush();
  };

  const handleCustomCharInput = (value: string) => {
    if (!value) {
      setCustomChar('');
      return;
    }
    const chars = Array.from(value);
    const last = chars[chars.length - 1];
    setCustomChar(last);
    setActiveChar(last);
  };

  const handleSwapFgBg = () => {
    if (!activeBgColor) {
      setActiveBgColor(activeColor);
      return;
    }
    const prevFg = activeColor;
    setActiveColor(activeBgColor);
    setActiveBgColor(prevFg);
  };

  /** Eyedropper result: glyph only when not blank, colour only when set, background always. */
  const applyPickedCell = (picked: PaintCell) => {
    if (picked.char && picked.char !== ' ') {
      setActiveChar(picked.char);
      setCustomChar(picked.char);
    }
    if (picked.color) {
      setActiveColor(picked.color);
    }
    setActiveBgColor(picked.bg);
  };

  return {
    tool,
    setTool,
    boxStyle,
    setBoxStyle,
    symmetryX,
    setSymmetryX,
    symmetryY,
    setSymmetryY,
    charCategory,
    setCharCategory,
    activeChar,
    customChar,
    activeColor,
    activeBgColor,
    setActiveBgColor,
    selectGlyph,
    selectFgColor,
    selectBgColor,
    handleCustomCharInput,
    handleSwapFgBg,
    applyPickedCell,
  };
}

export type BrushSettings = ReturnType<typeof useBrushSettings>;

/** A boolean that turns itself off `durationMs` after `flash()` (button feedback). */
export function useFlash(durationMs: number): [boolean, () => void] {
  const [on, setOn] = useState<boolean>(false);
  const flash = () => {
    setOn(true);
    window.setTimeout(() => setOn(false), durationMs);
  };
  return [on, flash];
}
