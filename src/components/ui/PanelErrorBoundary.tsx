import React from 'react';
import { t } from '../../i18n/i18n';
import { logger } from '../../utils/logger';

const log = logger.scope('react');

export interface PanelErrorBoundaryProps {
  /** Human readable panel name, shown in the fallback and written to the log. */
  name: string;
  children: React.ReactNode;
  /** When this value changes while the fallback is shown, the panel is retried automatically. */
  resetKey?: unknown;
  /** Called right before the panel is retried (recover button or `resetKey` change). */
  onReset?: () => void;
  className?: string;
}

interface PanelErrorBoundaryState {
  error: Error | null;
}

/**
 * Contains render errors of one heavy panel (timeline, node graph, paint) so they cannot unmount the
 * whole app (the root boundary in main.tsx would replace everything). Errors are logged through the
 * shared logger; the fallback offers a recover button that re-renders the panel.
 */
export class PanelErrorBoundary extends React.Component<
  PanelErrorBoundaryProps,
  PanelErrorBoundaryState
> {
  state: PanelErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): PanelErrorBoundaryState {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    log.error(`Panel "${this.props.name}" crashed`, error, info.componentStack ?? '');
  }

  componentDidUpdate(prev: PanelErrorBoundaryProps): void {
    if (this.state.error && !Object.is(prev.resetKey, this.props.resetKey)) {
      this.recover();
    }
  }

  private recover = (): void => {
    this.props.onReset?.();
    this.setState({ error: null });
  };

  render(): React.ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div
        role="alert"
        className={
          this.props.className ??
          'w-full h-full min-h-16 flex flex-col items-center justify-center gap-2 p-3 bg-[#05060a] border border-red-400/30 font-mono text-xs text-red-200'
        }
      >
        <div className="font-semibold">{t('viewport.panelError', { name: this.props.name })}</div>
        <div className="max-w-xl text-center text-red-200/80 break-words">{error.message}</div>
        <button
          type="button"
          onClick={this.recover}
          className="px-3 py-1 rounded-lg bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/40 text-sky-100"
        >
          {t('viewport.retry')}
        </button>
      </div>
    );
  }
}
