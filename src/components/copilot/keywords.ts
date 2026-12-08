/** Keyword helpers shared by the offline Copilot planner. */

export function hasAnyKeyword(text: string, keywords: string[]): boolean {
  return keywords.some((kw) => new RegExp(`(^|[^a-z0-9])${kw}($|[^a-z0-9])`, 'i').test(text));
}

export function extractPromptText(rawPrompt: string): string | null {
  const quoted = /["'«]([^"'»]{1,40})["'»]/.exec(rawPrompt);
  if (quoted && quoted[1].trim()) {
    return quoted[1].trim();
  }
  const afterKeyword = /(?:testo\s*3d|3d\s*text|testo|text|scritta|titolo|word|brand)\s*[:=-]?\s+(.+)$/i.exec(
    rawPrompt.trim()
  );
  if (afterKeyword && afterKeyword[1]) {
    // Strip trailing style/fx clauses if present
    const cleaned = afterKeyword[1]
      .replace(/\b(con|with|in|stile|style)\b.*$/i, '')
      .trim()
      .slice(0, 36);
    if (cleaned.length > 0) return cleaned;
  }
  return null;
}
