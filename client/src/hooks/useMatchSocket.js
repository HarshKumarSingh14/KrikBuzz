import { useEffect, useRef, useState } from 'react';

function buildWsUrl(matchId, sinceSeq) {
  const explicitBase = import.meta.env.VITE_WS_URL;
  if (explicitBase) {
    const base = explicitBase.replace(/\/$/, '');
    return `${base}/ws?matchId=${encodeURIComponent(matchId)}&since=${sinceSeq}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${sinceSeq}`;
}

export function useMatchSocket(
  matchId,
  { onBall, onLeaderboard, onCommentary, onChat, onReconnectSync } = {}
) {
  const [connectionStatus, setConnectionStatus] = useState('reconnecting');
  const [lastSeq, setLastSeq] = useState(0);

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef(new Set());
  const attemptRef = useRef(0);
  const callbacksRef = useRef({ onBall, onLeaderboard, onCommentary, onChat, onReconnectSync });

  useEffect(() => {
    callbacksRef.current = { onBall, onLeaderboard, onCommentary, onChat, onReconnectSync };
  }, [onBall, onLeaderboard, onCommentary, onChat, onReconnectSync]);

  useEffect(() => {
    if (!matchId) return undefined;

    let isUnmounted = false;
    let ws = null;
    let reconnectTimer = null;

    function connect() {
      if (isUnmounted) return;
      setConnectionStatus('reconnecting');

      const url = buildWsUrl(matchId, lastSeqRef.current);
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (isUnmounted) {
          ws.close();
          return;
        }
        const wasReconnect = attemptRef.current > 0;
        attemptRef.current = 0;
        setConnectionStatus('live');
        if (wasReconnect && callbacksRef.current.onReconnectSync) {
          callbacksRef.current.onReconnectSync();
        }
      };

      ws.onmessage = (event) => {
        if (isUnmounted) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'ball' && Number.isInteger(msg.seq)) {
          if (msg.seq <= lastSeqRef.current || seenSeqsRef.current.has(msg.seq)) {
            return;
          }
          seenSeqsRef.current.add(msg.seq);
          lastSeqRef.current = msg.seq;
          setLastSeq(msg.seq);
          callbacksRef.current.onBall?.(msg);
        } else if (msg.type === 'leaderboard') {
          callbacksRef.current.onLeaderboard?.(msg);
        } else if (msg.type === 'commentary') {
          callbacksRef.current.onCommentary?.(msg);
        } else if (msg.type === 'chat') {
          callbacksRef.current.onChat?.(msg);
        }
      };

      ws.onerror = () => {
        if (!isUnmounted && ws && ws.readyState === WebSocket.OPEN) {
          ws.close();
        }
      };

      ws.onclose = () => {
        if (isUnmounted) return;
        setConnectionStatus('reconnecting');
        const delay = Math.min(1000 * 2 ** attemptRef.current, 15000);
        attemptRef.current += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };
    }

    connect();

    return () => {
      isUnmounted = true;
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
      }
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      }
    };
  }, [matchId]);

  return { connectionStatus, lastSeq };
}
