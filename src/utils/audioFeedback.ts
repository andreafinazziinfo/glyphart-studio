/**
 * User-facing messages (Italian + short English hint) for microphone / audio file failures (TD-009).
 */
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
      return 'Microfono negato: consenti l’accesso dalle impostazioni del browser (Microphone permission denied).';
    case 'no_device':
      return 'Nessun microfono trovato: collega un dispositivo audio (No microphone available).';
    case 'busy':
      return 'Il microfono è occupato o non leggibile: chiudi le altre app che lo usano (Microphone busy).';
    case 'unsupported':
      return 'Acquisizione microfono non supportata da questo browser (Microphone not supported).';
    case 'decode':
      return `Impossibile decodificare il file audio${fileName ? ` "${fileName}"` : ''}: file corrotto o formato non supportato (Audio decode failed).`;
    default:
      return source === 'mic'
        ? 'Impossibile avviare il microfono (Could not start microphone).'
        : `Impossibile riprodurre il file audio${fileName ? ` "${fileName}"` : ''} (Could not play audio file).`;
  }
}
