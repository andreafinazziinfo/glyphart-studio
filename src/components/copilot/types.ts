import type { GlyphArtRpcMethod } from '../../utils/aiAutomationApi';

/** One allowlisted `window.__GLYPHART__` call planned by the Copilot. */
export interface CopilotAction {
  method: GlyphArtRpcMethod;
  args: unknown[];
  note?: string;
}
