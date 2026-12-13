import { logger } from "../../utils/logger";
import { t } from "../../i18n/i18n";
import { DEFAULT_PALETTE } from "./constants";
import { resizeGrid } from "./grid";
import { IMPORT_LIMITS, importArtFile } from "./import";
import { createBlankLayer, insertFrameAt, resizeAllFrames } from "./layerOps";
import type { PaintFrame } from "./types";
import type { PaintDocument } from "./usePaintDocument";

/**
 * Import of `.ans` / `.xp` / `.txt` art as a new frame after the active one. The grid grows to fit the art
 * (never shrinks); parsing lives in `./import` (pure, capped); failures surface through `onNotify`.
 */
export function usePaintImport(
  doc: PaintDocument,
  onNotify: ((msg: string) => void) | undefined,
) {
  const importFile = async (file: File) => {
    const result = await importArtFile(file, DEFAULT_PALETTE[3]);
    if (!result.ok) {
      onNotify?.(
        t(`paint.import.err.${result.error.code}`, {
          maxKb: String(IMPORT_LIMITS.maxFileBytes / 1024),
          maxCols: String(IMPORT_LIMITS.maxCols),
          maxRows: String(IMPORT_LIMITS.maxRows),
          maxLayers: String(IMPORT_LIMITS.maxLayers),
        }),
      );
      logger.scope("paint").warn("Paint import rejected", result.error.code);
      return;
    }
    const d = doc;
    const { art } = result;
    // Live refs: the document may have changed while the file was being read.
    const cols = Math.max(d.refs.gridCols.current, art.cols);
    const rows = Math.max(d.refs.gridRows.current, art.rows);
    const frame: PaintFrame = {
      id: d.makeId("frame"),
      layers: art.layers.map((grid, i) => ({
        ...createBlankLayer(
          d.makeId("layer"),
          t("paint.layerN", { n: String(i + 1) }),
          cols,
          rows,
        ),
        grid: resizeGrid(grid, cols, rows),
      })),
    };
    const insertIdx = d.refs.activeFrameIdx.current + 1;
    d.setPlaying(false);
    d.setFrames((prev) =>
      insertFrameAt(resizeAllFrames(prev, cols, rows), insertIdx, frame),
    );
    d.setGridCols(cols);
    d.setGridRows(rows);
    d.setActiveFrameIdx(insertIdx);
    d.setActiveLayerId(frame.layers[frame.layers.length - 1].id);
    d.setSoloLayerId(null);
    d.setTextCursor(null);
    d.clearHistory();
    onNotify?.(
      t("paint.import.done", {
        name: file.name,
        cols: String(art.cols),
        rows: String(art.rows),
        layers: String(art.layers.length),
      }),
    );
  };

  const handleDrop = (e: React.DragEvent) => {
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    e.preventDefault();
    void importFile(file);
  };
  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer?.types?.includes("Files")) e.preventDefault();
  };

  return { importFile, handleDrop, handleDragOver };
}

export type PaintImport = ReturnType<typeof usePaintImport>;
