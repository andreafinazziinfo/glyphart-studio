import { aspectMatches } from '../depth/depthGeometry';
import type { DepthSlice } from '../state/depthStore';
import { logger } from '../utils/logger';
import { DEPTH_MAP_INPUT_LIMITS, depthError, type ValidatedPng } from '../utils/automationGridDepth';

/** Shown in the depth panel ("Depth map: API"), so the user can tell that a map came from automation. */
export const API_DEPTH_MAP_LABEL = 'API';

/**
 * Full decode of the pixels, null when any of it fails. Not the `<img>` of the panel's file input: Chromium
 * fires `load` (and resolves `decode()`) for a PNG whose image data is corrupt, which would silently give a
 * blank map; `createImageBitmap` rejects it. It reads the in-memory blob: no URL, no request.
 */
async function decodePng(png: ValidatedPng): Promise<ImageBitmap | null> {
  try {
    return await createImageBitmap(new Blob([png.bytes], { type: 'image/png' }));
  } catch (err) {
    logger.scope('api').debug('Depth map refused by the image decoder', err);
    return null;
  }
}

/**
 * Applies a depth map sent through the automation API (ADR-030). `png` already passed the header checks;
 * here it is matched with the loaded picture, decoded by the browser and applied only if nothing changed
 * meanwhile. A refusal throws and leaves store and session untouched (no notice in the panel: the caller is
 * remote, the user did nothing wrong). Once applied, the session owns the bitmap and closes it.
 */
export async function applyApiDepthMap(
  depth: DepthSlice,
  png: ValidatedPng | null,
  beforeApply: () => void
): Promise<void> {
  if (!png) {
    beforeApply();
    depth.actions.clearMap();
    return;
  }
  const source = depth.session.original();
  if (!source) {
    throw depthError('DEPTH_NO_SOURCE', 'No still image is loaded in the Studio: a depth map needs one.');
  }
  if (!aspectMatches(source.width, source.height, png.width, png.height)) {
    throw depthError(
      'DEPTH_ASPECT_MISMATCH',
      `The map is ${png.width}x${png.height}, the image is ${source.width}x${source.height}: same aspect ratio required.`
    );
  }
  const revision = depth.store.getState().revision;
  const bitmap = await decodePng(png);
  if (!bitmap) throw depthError('DEPTH_DECODE_FAILED', 'The browser could not decode the depth map.');
  let applied = false;
  try {
    if (bitmap.width !== png.width || bitmap.height !== png.height) {
      throw depthError('DEPTH_DECODE_FAILED', 'The decoded size differs from the PNG header.');
    }
    // Implied by the two checks above and the header cap; kept so the cap never rests on the parser alone.
    if (Math.max(bitmap.width, bitmap.height) > DEPTH_MAP_INPUT_LIMITS.maxSide) {
      throw depthError('DEPTH_TOO_LARGE', `The decoded map is larger than ${DEPTH_MAP_INPUT_LIMITS.maxSide} px per side.`);
    }
    beforeApply();
    if (depth.store.getState().revision !== revision) {
      throw depthError('DEPTH_SOURCE_CHANGED', 'The image or its depth map changed during the decode: map not applied.');
    }
    applied = depth.actions.mapLoaded(bitmap, bitmap.width, bitmap.height, API_DEPTH_MAP_LABEL) === 'ok';
    if (!applied) throw depthError('DEPTH_DECODE_FAILED', 'The Studio refused the depth map.');
  } finally {
    if (!applied) bitmap.close(); // a refused map must not wait for the garbage collector
  }
}
