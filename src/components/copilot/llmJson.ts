import { logger } from '../../utils/logger';

const log = logger.scope('copilot');

function asPlainObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Parses the outermost `{...}` of the text; null when it is not a JSON object. */
function parseBraceSlice(candidate: string): Record<string, unknown> | null {
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return asPlainObject(JSON.parse(candidate.slice(start, end + 1)) as unknown);
  } catch (err) {
    // Not valid JSON even after slicing the braces: caller reports "no JSON found" to the user.
    log.debug('LLM JSON slice parse failed', err);
    return null;
  }
}

/** Extracts the JSON object an LLM answered with (fenced block, bare JSON or prose-wrapped). */
export function extractJsonObjectFromLlm(rawText: string): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return asPlainObject(JSON.parse(candidate) as unknown);
  } catch (err) {
    // Expected for prose-wrapped answers: retry by extracting the outermost {...}.
    log.debug('LLM JSON direct parse failed, trying brace slice', err);
    return parseBraceSlice(candidate);
  }
}
