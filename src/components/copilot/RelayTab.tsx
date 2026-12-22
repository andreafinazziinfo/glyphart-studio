import { ALLOWED_RPC_METHODS } from '../../utils/aiAutomationApi';
import React from 'react';
import { AlertCircle, Check, CheckCircle2, Copy, Plug, Terminal, Trash2, Unplug } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { setPostMessageAllowedOrigins } from '../../utils/aiAutomationApi';
import type { RelayConnectionState } from './shared';
import type { useRelayConnection } from './useRelayConnection';

type RelayTabProps = ReturnType<typeof useRelayConnection>;

const STATUS_BADGE_CLASS: Record<RelayConnectionState, string> = {
  connected: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  connecting: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  error: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  disconnected: 'bg-white/5 text-slate-400 border-white/10',
};

/** Tab 3: live MCP relay connection form and incoming RPC log. */
export const RelayTab: React.FC<RelayTabProps> = ({
  relayUrl,
  setRelayUrl,
  relayToken,
  setRelayToken,
  rpcOriginsText,
  setRpcOriginsText,
  relayStatus,
  relayError,
  relayClientId,
  relayLogs,
  clearRelayLogs,
  copiedCmd,
  connectRelay,
  disconnectRelay,
  handleCopyRelayCmd,
}) => {
  const { t } = useI18n();
  const statusLabel: Record<RelayConnectionState, string> = {
    connected: t('copilot.connected'),
    connecting: t('copilot.connecting'),
    error: t('copilot.offlineError'),
    disconnected: t('copilot.disconnected'),
  };
  const statusBadge = { label: statusLabel[relayStatus], cls: STATUS_BADGE_CLASS[relayStatus] };
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-200">
            Two-Way Live MCP WebSocket Relay
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusBadge.cls}`}
          >
            {statusBadge.label}
          </span>
        </div>

        <p className="text-[11px] text-slate-400">
          {t('copilot.relayIntro1')} <strong className="text-slate-200">Cursor</strong>, <strong className="text-slate-200">Claude</strong>{' '}
          {t('copilot.or')} <strong className="text-slate-200">Antigravity</strong> {t('copilot.relayIntro2')}
        </p>

        <label className="block">
          <span className="text-[11px] text-slate-400">{t('copilot.relayUrl')}</span>
          <input
            type="text"
            value={relayUrl}
            onChange={(e) => setRelayUrl(e.target.value)}
            disabled={relayStatus === 'connected' || relayStatus === 'connecting'}
            className="mt-1 w-full rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white disabled:opacity-60 focus:border-emerald-400/50 focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="text-[11px] text-slate-400">{t('copilot.relayToken')}</span>
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={relayToken}
            onChange={(e) => setRelayToken(e.target.value)}
            disabled={relayStatus === 'connected' || relayStatus === 'connecting'}
            placeholder={t('copilot.tokenPlaceholder')}
            data-testid="relay-token-input"
            className="mt-1 w-full rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white disabled:opacity-60 focus:border-emerald-400/50 focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="text-[11px] text-slate-400">
            {t('copilot.origins')}
          </span>
          <textarea
            rows={2}
            spellCheck={false}
            value={rpcOriginsText}
            onChange={(e) => {
              setRpcOriginsText(e.target.value);
              setPostMessageAllowedOrigins(e.target.value.split(/\r?\n/));
            }}
            placeholder="https://example.com"
            className="mt-1 w-full rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white focus:border-emerald-400/50 focus:outline-none"
          />
        </label>

        <div className="flex gap-2">
          {relayStatus === 'connected' || relayStatus === 'connecting' ? (
            <button
              type="button"
              onClick={disconnectRelay}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition"
            >
              <Unplug className="h-3.5 w-3.5" />
              {t('copilot.disconnect')}
            </button>
          ) : (
            <button
              type="button"
              onClick={connectRelay}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-sky-500 px-3 py-2 text-xs font-semibold text-white hover:brightness-110 transition"
            >
              <Plug className="h-3.5 w-3.5" />
              {t('copilot.connect')}
            </button>
          )}
        </div>

        {relayClientId && (
          <div className="flex items-center justify-between rounded-lg border border-emerald-400/20 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-[10px] text-emerald-200">
            <span>Session ID: {relayClientId}</span>
            <span>{t('copilot.methodsActive', { count: ALLOWED_RPC_METHODS.length })}</span>
          </div>
        )}

        {relayError && (
          <div className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
            {relayError}
          </div>
        )}

        <div className="rounded-lg border border-white/10 bg-black/50 p-2.5">
          <div className="flex items-center justify-between mb-1">
            <span className="flex items-center gap-1 text-[10px] font-medium text-slate-400">
              <Terminal className="h-3 w-3" /> {t('copilot.startRelay')}
            </span>
            <button
              type="button"
              onClick={handleCopyRelayCmd}
              className="inline-flex items-center gap-1 text-[10px] text-sky-300 hover:text-sky-200"
            >
              {copiedCmd ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copiedCmd ? t('copilot.copied') : t('copilot.copy')}
            </button>
          </div>
          <code className="block break-all font-mono text-[11px] text-emerald-300">
            node packages/mcp-bridge/live-relay.mjs
          </code>
        </div>
      </div>

      {/* Incoming RPC Log */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Incoming MCP RPC Log ({relayLogs.length})
          </span>
          {relayLogs.length > 0 && (
            <button
              type="button"
              onClick={() => clearRelayLogs()}
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
            >
              <Trash2 className="h-3 w-3" /> {t('copilot.clear')}
            </button>
          )}
        </div>
        {relayLogs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/10 p-4 text-center text-[11px] text-slate-500">
            {t('copilot.waitingCalls1')} <code className="text-slate-300">live_studio_call</code> {t('copilot.waitingCalls2')}
          </div>
        ) : (
          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
            {relayLogs.map((entry) => (
              <div
                key={entry.id}
                className="rounded-lg border border-white/10 bg-black/40 p-2 font-mono text-[11px]"
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-emerald-300 font-semibold">
                    {entry.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                    )}
                    {entry.method}()
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {entry.time} · {entry.durationMs ?? 0}ms
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[10px] text-slate-400">
                  {entry.argsSummary}
                </div>
                <div className="mt-0.5 text-[10px] text-slate-300">{entry.detail}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
