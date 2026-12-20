import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { prepareAutomationReady } from './app/automationReady';
import { initI18n, t } from './i18n/i18n';
import { registerServiceWorker } from './pwa/register';
import { installTrustedTypesDefaultPolicy } from './security/cspPolicy';
import { installGlobalErrorHandlers } from './utils/globalErrorHandlers';
import { logger } from './utils/logger';

interface ErrorBoundaryState {
  error: Error | null;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    logger.scope('react').error('Uncaught React error', error, info.componentStack ?? '');
  }

  render() {
    if (this.state.error) {
      return (
        <div className="w-screen h-screen bg-[#05060a] text-white flex flex-col items-center justify-center p-6 font-mono">
          <div className="max-w-xl w-full rounded-2xl border border-red-400/40 bg-red-950/20 p-6 space-y-3">
            <div className="text-sm font-semibold text-red-300">
              {t('app.runtimeError')}
            </div>
            <pre className="text-xs text-red-200/90 whitespace-pre-wrap break-words bg-black/60 p-3 rounded-xl border border-white/10 max-h-60 overflow-auto">
              {this.state.error.message}
              {'\n'}
              {this.state.error.stack}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-3 py-1.5 rounded-lg bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/40 text-xs text-sky-100"
            >
              {t('app.reload')}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function render(): void {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <RootErrorBoundary>
        <App />
      </RootErrorBoundary>
    </React.StrictMode>
  );
}

// TD-051: window.__GLYPHART_READY__ and the early RPC buffer exist before the API chunk loads.
prepareAutomationReady();

// TD-049: errors outside React reach the log ring buffer; a stale lazy chunk after a deploy reloads once.
installGlobalErrorHandlers();

// Before any third-party code can create a worker (Draco, mediabunny): see src/security/cspPolicy.ts.
installTrustedTypesDefaultPolicy();

// The active catalogue (one small chunk) is loaded before the first render: no flash of untranslated keys.
initI18n()
  .catch((err: unknown) => logger.scope('i18n').error('Message catalogue unavailable', err))
  .finally(render);

registerServiceWorker();
