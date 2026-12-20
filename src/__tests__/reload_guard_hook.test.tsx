// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useReloadGuard } from '../app/useReloadGuard';
import { createAppStores } from '../state/appStores';
import { reloadBlockedBy } from '../utils/reloadGuard';

describe('useReloadGuard (TD-049 b)', () => {
  it('blocks the reload while recording, API-exporting or holding timeline keyframes, and releases on unmount', () => {
    const stores = createAppStores();
    const { unmount } = renderHook(() => useReloadGuard(stores));
    expect(reloadBlockedBy()).toBeNull();

    stores.exports.store.setState({ recording: true });
    expect(reloadBlockedBy()).toBe('recording');
    stores.exports.store.setState({ recording: false, apiExporting: { active: true, progress: 0.2 } });
    expect(reloadBlockedBy()).toBe('api-export');
    stores.exports.store.setState({ apiExporting: null });
    expect(reloadBlockedBy()).toBeNull();

    stores.timeline.store.setState({
      keyframes: [{ id: 'k', time: 1, label: 'k' } as never],
    });
    expect(reloadBlockedBy()).toBe('timeline-edits');

    unmount();
    expect(reloadBlockedBy()).toBeNull();
  });
});
