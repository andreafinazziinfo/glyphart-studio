/**
 * User-facing messages (Italian + short English hint) for microphone / audio file failures (TD-009).
 */
import { t } from '../i18n/i18n';
export type AudioFailureKind = 'denied' | 'no_device' | 'busy' | 'unsupported' | 'decode' | 'other';
export type AudioFailureSource = 'mic' | 'file';

/** Maps a thrown value to a failure kind. `source` disambiguates NotSupportedError (unsupported mic vs. undecodable file). */
export function classifyAudioError(err: unknown, source: AudioFailureSource): AudioFailureKind {
  const name =
    typeof err === 'object' && err !== null && 'name' in err ? String((err as { name: unknown }).name) : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'no_device';
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy';
  if (name === 'NotSupportedError' || name === 'EncodingError') {
    return source === 'file' ? 'decode' : 'unsupported';
  }
  const message = err instanceof Error ? err.message : '';
  if (/not supported/i.test(message)) return source === 'file' ? 'decode' : 'unsupported';
  if (/decode|decoding|corrupt/i.test(message)) return 'decode';
  return 'other';
}

export function describeAudioFailure(
  kind: AudioFailureKind,
  source: AudioFailureSource,
  fileName?: string
): string {
  switch (kind) {
    case 'denied':
      return t('audio.denied');
    case 'no_device':
      return t('audio.noDevice');
    case 'busy':
      return t('audio.busy');
    case 'unsupported':
      return t('audio.unsupported');
    case 'decode':
      return t('audio.decode', { file: fileName ? ` "${fileName}"` : '' });
    default:
      return source === 'mic'
        ? t('audio.micFailed')
        : t('audio.fileFailed', { file: fileName ? ` "${fileName}"` : '' });
  }
}
