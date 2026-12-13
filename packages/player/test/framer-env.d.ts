// Type stubs so `npm run typecheck` can check framer/GlyphPlayer.tsx without the Framer runtime.
declare module 'framer' {
  export const ControlType: Record<
    'String' | 'Enum' | 'Color' | 'Number' | 'Boolean',
    string
  >;
  export const RenderTarget: { current(): string; canvas: string };
  export function addPropertyControls(component: unknown, controls: Record<string, unknown>): void;
}
declare module 'https://cdn.jsdelivr.net/npm/@glyphart/player@6.0.0/dist/index.mjs' {
  export function registerGlyphPlayerElement(tagName?: string): void;
}
