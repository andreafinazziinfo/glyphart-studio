// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { InstantExports } from '../components/export/InstantExports';

const base = {
  frameOptions: undefined,
  recording: false,
  recordSeconds: 0,
  onToggleRecord: () => {},
  onDownloadPng: () => {},
  onDownloadSvg: () => {},
  onDownloadTxt: () => {},
};

describe('InstantExports: cell-grid JSON card (F3)', () => {
  it('is hidden when the host does not provide the handler', () => {
    render(<InstantExports {...base} />);
    expect(screen.queryByText(/\.JSON/)).toBeNull();
  });

  it('shows the card and calls the handler once per click', () => {
    const onJson = vi.fn();
    render(<InstantExports {...base} onDownloadCellGridJson={onJson} />);
    fireEvent.click(screen.getByRole('button', { name: /\.JSON/ }));
    expect(onJson).toHaveBeenCalledTimes(1);
  });
});
