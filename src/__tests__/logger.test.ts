import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOG_BUFFER_SIZE,
  LOG_LEVEL_STORAGE_KEY,
  clearLogEntries,
  getLogEntries,
  logger,
  redactSecrets,
} from '../utils/logger';

function stubStorage(level: string | null, throws = false) {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      if (throws) throw new Error('denied');
      return level;
    },
  });
}

describe('logger', () => {
  beforeEach(() => {
    clearLogEntries();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'debug').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('honours the stored level for console output but always buffers', () => {
    stubStorage('error');
    logger.warn('w');
    logger.error('e');
    expect(console.warn).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(getLogEntries().map((e) => e.level)).toEqual(['warn', 'error']);
  });

  it('debug level prints everything; silent prints nothing', () => {
    stubStorage('debug');
    logger.debug('d');
    expect(console.debug).toHaveBeenCalledTimes(1);
    stubStorage('silent');
    logger.error('x');
    expect(console.error).not.toHaveBeenCalled();
  });

  it('falls back to a default when localStorage throws or holds garbage', () => {
    stubStorage(null, true);
    expect(() => logger.warn('ok')).not.toThrow();
    stubStorage('nonsense');
    expect(() => logger.error('ok')).not.toThrow();
    expect(LOG_LEVEL_STORAGE_KEY).toBe('glyphart:logLevel');
  });

  it('scoped child loggers prefix and nest', () => {
    stubStorage('debug');
    const child = logger.scope('engine').scope('gl');
    child.info('hello', new Error('boom'));
    const [entry] = getLogEntries();
    expect(entry.scope).toBe('engine.gl');
    expect(entry.detail).toBe('Error: boom');
    expect(console.info).toHaveBeenCalledWith('[GlyphArt:engine.gl]', 'hello', 'Error: boom');
  });

  it('keeps a ring buffer of the last entries and returns a copy', () => {
    stubStorage('silent');
    for (let i = 0; i < LOG_BUFFER_SIZE + 25; i++) logger.info(`m${i}`);
    const logs = getLogEntries();
    expect(logs).toHaveLength(LOG_BUFFER_SIZE);
    expect(logs[0].message).toBe('m25');
    (logs as unknown as unknown[]).length = 0;
    expect(getLogEntries()).toHaveLength(LOG_BUFFER_SIZE);
  });

  it('redacts relay tokens and API keys in messages and details', () => {
    stubStorage('debug');
    const hex = 'a'.repeat(48);
    logger.warn(`relay token=${hex} failed`, { Authorization: 'Bearer abcdef1234567890', key: 'sk-abcdefghijklmnopqrstuvwx' });
    const [entry] = getLogEntries();
    const all = `${entry.message} ${entry.detail ?? ''}`;
    expect(all).not.toContain(hex);
    expect(all).not.toContain('abcdef1234567890');
    expect(all).not.toContain('sk-abcdefghijkl');
    expect(all).toContain('[redacted]');
    expect(redactSecrets('plain text stays')).toBe('plain text stays');
    expect(redactSecrets('glyphart-token.abc123XYZ')).toBe('glyphart-token.[redacted]');
  });
});
