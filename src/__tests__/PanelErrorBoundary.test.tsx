// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PanelErrorBoundary } from '../components/ui/PanelErrorBoundary';
import { clearLogEntries, getLogEntries } from '../utils/logger';

let shouldThrow = true;
function Bomb(): React.ReactElement {
  if (shouldThrow) throw new Error('boom-in-panel');
  return <div>panel ok</div>;
}

describe('PanelErrorBoundary', () => {
  beforeEach(() => {
    shouldThrow = true;
    clearLogEntries();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('renders children when nothing throws', () => {
    shouldThrow = false;
    render(
      <PanelErrorBoundary name="Timeline">
        <Bomb />
      </PanelErrorBoundary>
    );
    expect(screen.getByText('panel ok')).toBeTruthy();
  });

  it('contains a render error, keeps siblings mounted and logs it', () => {
    render(
      <div>
        <div>sibling stays</div>
        <PanelErrorBoundary name="Timeline">
          <Bomb />
        </PanelErrorBoundary>
      </div>
    );
    expect(screen.getByText('sibling stays')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Timeline');
    expect(screen.getByRole('button', { name: /riprova/i })).toBeTruthy();
    const logged = getLogEntries().filter((e) => e.level === 'error');
    expect(logged.length).toBeGreaterThan(0);
    expect(JSON.stringify(logged)).toContain('boom-in-panel');
    expect(JSON.stringify(logged)).toContain('Timeline');
  });

  it('recovers when the recover button is pressed and the cause is gone', () => {
    render(
      <PanelErrorBoundary name="Paint">
        <Bomb />
      </PanelErrorBoundary>
    );
    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: /riprova/i }));
    expect(screen.getByText('panel ok')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('stays in the fallback if the child still throws after recover', () => {
    render(
      <PanelErrorBoundary name="Nodi">
        <Bomb />
      </PanelErrorBoundary>
    );
    fireEvent.click(screen.getByRole('button', { name: /riprova/i }));
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('resets automatically when resetKey changes', () => {
    const { rerender } = render(
      <PanelErrorBoundary name="Timeline" resetKey={1}>
        <Bomb />
      </PanelErrorBoundary>
    );
    expect(screen.getByRole('alert')).toBeTruthy();
    shouldThrow = false;
    rerender(
      <PanelErrorBoundary name="Timeline" resetKey={2}>
        <Bomb />
      </PanelErrorBoundary>
    );
    expect(screen.getByText('panel ok')).toBeTruthy();
  });

  it('calls onReset when recovering', () => {
    const onReset = vi.fn();
    render(
      <PanelErrorBoundary name="Timeline" onReset={onReset}>
        <Bomb />
      </PanelErrorBoundary>
    );
    fireEvent.click(screen.getByRole('button', { name: /riprova/i }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
