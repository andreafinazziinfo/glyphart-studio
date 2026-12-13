// Resolvable stand-in for the `framer` package (vitest alias); the tests replace it with vi.mock.
export const ControlType = {};
export const RenderTarget = { current: () => 'preview', canvas: 'canvas' };
export function addPropertyControls(): void {}
