import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { t as translateNow } from '../../i18n/i18n';
import { getPostMessageAllowedOrigins } from '../../utils/aiAutomationApi';
import {
  answerRelayCall,
  asRelayCall,
  helloFrame,
  isLoopbackRelayUrl,
  isRelayRateLimitClose,
  isValidRelayToken,
  isWelcomeFrame,
  parseRelayFrame,
} from './relayProtocol';
import { DEFAULT_RELAY_URL, log, type LogEntry, type RelayConnectionState } from './shared';

function closeQuietly(ws: WebSocket | null, context: string): void {
  if (!ws) return;
  try {
    ws.close();
  } catch (err) {
    // The socket is discarded right after; a failed close() is harmless.
    log.debug(`WebSocket close ${context} failed`, err);
  }
}

/** Tab 3: live MCP relay WebSocket (loopback only, token in memory only, calls pass the allowlist). */
export function useRelayConnection(onNotifyRef: MutableRefObject<((msg: string) => void) | undefined>) {
  const [relayUrl, setRelayUrl] = useState<string>(DEFAULT_RELAY_URL);
  // Per-start secret printed by live-relay.mjs. Kept in memory only (never persisted).
  const [relayToken, setRelayToken] = useState<string>('');
  const [rpcOriginsText, setRpcOriginsText] = useState<string>(() => getPostMessageAllowedOrigins().join('\n'));
  const [relayStatus, setRelayStatus] = useState<RelayConnectionState>('disconnected');
  const [relayError, setRelayError] = useState<string | null>(null);
  const [relayClientId, setRelayClientId] = useState<string | null>(null);
  const [relayLogs, setRelayLogs] = useState<LogEntry[]>([]);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  // Close WebSocket cleanly if component unmounts
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        closeQuietly(wsRef.current, 'on unmount');
        wsRef.current = null;
      }
    };
  }, []);

  const appendRelayLog = useCallback((entry: LogEntry) => {
    setRelayLogs((prev) => [entry, ...prev].slice(0, 80));
  }, []);

  const disconnectRelay = useCallback(() => {
    if (wsRef.current) {
      closeQuietly(wsRef.current, 'on disconnect');
      wsRef.current = null;
    }
    setRelayStatus('disconnected');
    setRelayClientId(null);
    setRelayError(null);
    onNotifyRef.current?.('Live MCP Relay disconnesso');
  }, [onNotifyRef]);

  const attachSocketHandlers = useCallback(
    (ws: WebSocket, trimmedUrl: string) => {
      ws.onopen = () => {
        setRelayStatus('connected');
        setRelayError(null);
        try {
          ws.send(helloFrame());
        } catch (err) {
          log.warn('Relay hello message could not be sent', err);
        }
        onNotifyRef.current?.(`Live MCP Relay connesso (${trimmedUrl})`);
      };

      ws.onmessage = (event: MessageEvent) => {
        const msg = parseRelayFrame(event.data);
        if (!msg) return;
        if (isWelcomeFrame(msg)) {
          setRelayClientId(msg.clientId);
          return;
        }
        const call = asRelayCall(msg);
        if (call) void answerRelayCall(call, ws).then(appendRelayLog);
      };

      ws.onerror = () => {
        setRelayStatus('error');
        setRelayError(
          translateNow('copilot.connectFailed', {
            url: trimmedUrl,
            origin: typeof window !== 'undefined' ? window.location.origin : '',
          })
        );
      };

      ws.onclose = (event?: CloseEvent) => {
        if (wsRef.current === ws) {
          wsRef.current = null;
          setRelayClientId(null);
          if (isRelayRateLimitClose(event)) {
            // TD-049 e: say why the relay hung up instead of a silent "disconnected".
            log.warn('Relay closed the connection: rate limit');
            setRelayStatus('error');
            setRelayError(translateNow('copilot.relayRateLimited'));
          } else {
            setRelayStatus((prev) => (prev === 'error' ? 'error' : 'disconnected'));
          }
        }
      };
    },
    [appendRelayLog, onNotifyRef]
  );

  const connectRelay = useCallback(() => {
    const trimmedUrl = relayUrl.trim();
    if (!isLoopbackRelayUrl(trimmedUrl)) {
      setRelayStatus('error');
      setRelayError(translateNow('copilot.loopbackOnly'));
      return;
    }

    const token = relayToken.trim();
    if (!isValidRelayToken(token)) {
      setRelayStatus('error');
      setRelayError(translateNow('copilot.tokenRequired'));
      return;
    }

    closeQuietly(wsRef.current, 'before reconnect');
    wsRef.current = null;

    setRelayStatus('connecting');
    setRelayError(null);

    try {
      const ws = new WebSocket(trimmedUrl, [`glyphart-token.${token}`]);
      wsRef.current = ws;
      attachSocketHandlers(ws, trimmedUrl);
    } catch (err) {
      log.error('Relay connection failed', err);
      setRelayStatus('error');
      setRelayError(err instanceof Error ? err.message : String(err));
    }
  }, [relayUrl, relayToken, attachSocketHandlers]);

  const handleCopyRelayCmd = useCallback(() => {
    const cmd = 'node packages/mcp-bridge/live-relay.mjs';
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(cmd).then(
        () => {
          setCopiedCmd(true);
          setTimeout(() => setCopiedCmd(false), 1800);
        },
        (err: unknown) => {
          log.warn('Copying relay command to clipboard failed', err);
          onNotifyRef.current?.(translateNow('copilot.copyFailed'));
        }
      );
      return;
    }
    onNotifyRef.current?.(translateNow('copilot.clipboardUnavailable'));
  }, [onNotifyRef]);

  const clearRelayLogs = useCallback(() => setRelayLogs([]), []);

  return {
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
  };
}
