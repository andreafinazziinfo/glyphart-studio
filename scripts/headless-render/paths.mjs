// File checks of the headless renderer, all done before a browser starts (Piano v10 F6, ADR-028).
import { constants, accessSync, lstatSync, readFileSync, readlinkSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { EXIT, RENDER_LIMITS, RenderCliError, checkGlyphText } from './core.mjs';

const usageError = (msg) => new RenderCliError(msg, EXIT.USAGE);

/** Final location of a path that may not exist yet: symlinks (dangling ones too) and parents resolved. */
export function resolveTarget(file, depth = 0) {
  const abs = path.resolve(file);
  try {
    return realpathSync(abs);
  } catch {
    // The file does not exist yet, or it is a dangling symlink.
  }
  let link = null;
  try {
    if (lstatSync(abs).isSymbolicLink()) link = readlinkSync(abs);
  } catch {
    // nothing at this path
  }
  if (link !== null && depth < 20) return resolveTarget(path.resolve(path.dirname(abs), link), depth + 1);
  try {
    return path.join(realpathSync(path.dirname(abs)), path.basename(abs));
  } catch {
    return abs;
  }
}

/** True when both paths name the same file, through symlinks, hard links or a case-insensitive disk. */
export function isSameFile(a, b) {
  if (resolveTarget(a) === resolveTarget(b)) return true;
  try {
    const sa = statSync(a, { bigint: true });
    const sb = statSync(b, { bigint: true });
    return sa.ino !== 0n && sa.dev === sb.dev && sa.ino === sb.ino;
  } catch {
    return false; // at least one does not exist
  }
}

function checkWritableTarget(file, flag) {
  const target = resolveTarget(file);
  const dir = path.dirname(target);
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    throw usageError(`${flag}: the folder ${dir} does not exist`);
  }
  const existing = statSync(target, { throwIfNoEntry: false });
  if (existing?.isDirectory()) throw usageError(`${flag}: ${file} is a folder`);
  try {
    accessSync(existing ? target : dir, constants.W_OK);
  } catch {
    throw usageError(`${flag}: ${existing ? file : dir} is not writable`);
  }
}

/** Refuses output paths that would overwrite the input or each other, or that cannot be written (exit 1). */
export function checkRenderPaths({ input, output, frameHashes }) {
  if (isSameFile(output, input)) throw usageError('-o points to the input .glyph file: it would be overwritten');
  if (frameHashes) {
    if (isSameFile(frameHashes, input)) throw usageError('--frame-hashes points to the input .glyph file: it would be overwritten');
    if (isSameFile(frameHashes, output)) throw usageError('-o and --frame-hashes point to the same file');
  }
  checkWritableTarget(output, '-o');
  if (frameHashes) checkWritableTarget(frameHashes, '--frame-hashes');
}

/** Reads the .glyph; the size is checked with `stat` first, so an oversized file is never loaded. */
export function readGlyphFile(file) {
  const st = statSync(file);
  if (st.isDirectory()) throw usageError(`${file} is a folder, not a .glyph file`);
  if (st.size > RENDER_LIMITS.maxGlyphBytes) {
    throw new RenderCliError(`The .glyph file is larger than ${RENDER_LIMITS.maxGlyphBytes / 1024 / 1024} MB`, EXIT.INVALID_GLYPH);
  }
  return checkGlyphText(readFileSync(file, 'utf8'));
}
