const { WebSocketServer, WebSocket } = require('ws');
const Match = require('../models/Match');
const Ball = require('../models/Ball');

const clientsByMatch = new Map();
let wssInstance = null;
let heartbeatTimer = null;

function addClient(matchId, clientEntry) {
  let set = clientsByMatch.get(matchId);
  if (!set) {
    set = new Set();
    clientsByMatch.set(matchId, set);
  }
  set.add(clientEntry);
}

function removeClient(matchId, clientEntry) {
  const set = clientsByMatch.get(matchId);
  if (!set) return;
  set.delete(clientEntry);
  if (set.size === 0) {
    clientsByMatch.delete(matchId);
  }
}

function safeSend(ws, payloadObj) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payloadObj));
  }
}

function attachWebSocketServer(httpServer) {
  if (wssInstance) {
    return wssInstance;
  }

  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  wssInstance = wss;

  wss.on('connection', async (ws, req) => {
    let clientEntry = null;
    let matchId = null;

    try {
      const url = new URL(req.url || '/ws', 'http://localhost');
      matchId = (url.searchParams.get('matchId') || '').trim();
      const sinceParam = url.searchParams.get('since');

      if (!matchId) {
        safeSend(ws, { type: 'error', error: 'matchId query parameter is required' });
        ws.close(1008, 'matchId required');
        return;
      }

      let sinceSeq = 0;
      if (sinceParam !== null && sinceParam !== '') {
        const parsed = Number(sinceParam);
        if (!Number.isInteger(parsed) || parsed < 0) {
          safeSend(ws, {
            type: 'error',
            error: 'Invalid since parameter; must be a non-negative integer',
          });
          ws.close(1008, 'invalid since');
          return;
        }
        sinceSeq = parsed;
      }

      // Register client immediately in 'replaying' mode so live broadcasts are buffered
      // and never lost or duplicated during the async DB replay handoff.
      clientEntry = {
        ws,
        matchId,
        state: 'replaying',
        lastSentSeq: sinceSeq,
        buffer: [],
        isAlive: true,
      };
      addClient(matchId, clientEntry);

      ws.on('pong', () => {
        if (clientEntry) clientEntry.isAlive = true;
      });

      ws.on('close', () => {
        if (clientEntry && matchId) {
          removeClient(matchId, clientEntry);
        }
      });

      ws.on('error', () => {
        if (clientEntry && matchId) {
          removeClient(matchId, clientEntry);
        }
      });

      const matchExists = await Match.exists({ matchId });
      if (!matchExists) {
        safeSend(ws, { type: 'error', error: 'Match not found' });
        ws.close(1008, 'match not found');
        return;
      }

      const replayBalls = await Ball.find({
        matchId,
        seq: { $gt: sinceSeq },
      }).sort({ seq: 1 });

      if (ws.readyState !== WebSocket.OPEN) {
        return;
      }

      for (const ball of replayBalls) {
        if (ws.readyState !== WebSocket.OPEN) {
          return;
        }
        if (ball.seq > clientEntry.lastSentSeq) {
          safeSend(ws, {
            type: 'ball',
            seq: ball.seq,
            ball: ball.toDTO(),
          });
          clientEntry.lastSentSeq = ball.seq;
        }
      }

      // Drain any events buffered while replay was running, deduplicating by seq
      for (const msg of clientEntry.buffer) {
        if (ws.readyState !== WebSocket.OPEN) {
          return;
        }
        if (msg.type === 'ball') {
          if (msg.seq > clientEntry.lastSentSeq) {
            safeSend(ws, msg);
            clientEntry.lastSentSeq = msg.seq;
          }
        } else {
          safeSend(ws, msg);
        }
      }

      clientEntry.buffer = [];
      clientEntry.state = 'live';
    } catch (err) {
      console.error('WebSocket connection error:', err);
      if (ws.readyState === WebSocket.OPEN) {
        safeSend(ws, { type: 'error', error: 'WebSocket initialization failed' });
        ws.close(1011, 'internal error');
      }
      if (clientEntry && matchId) {
        removeClient(matchId, clientEntry);
      }
    }
  });

  heartbeatTimer = setInterval(() => {
    for (const set of clientsByMatch.values()) {
      for (const client of set) {
        if (!client.isAlive) {
          client.ws.terminate();
          set.delete(client);
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }
  }, 30000);

  wss.on('close', () => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    clientsByMatch.clear();
  });

  return wss;
}

function dispatchToMatch(matchId, payloadObj) {
  const set = clientsByMatch.get(matchId);
  if (!set || set.size === 0) {
    return;
  }

  const serialized = JSON.stringify(payloadObj);

  for (const client of set) {
    if (client.ws.readyState !== WebSocket.OPEN) {
      continue;
    }
    if (client.state === 'replaying') {
      client.buffer.push(payloadObj);
      continue;
    }
    if (payloadObj.type === 'ball') {
      if (payloadObj.seq > client.lastSentSeq) {
        client.ws.send(serialized);
        client.lastSentSeq = payloadObj.seq;
      }
    } else {
      client.ws.send(serialized);
    }
  }
}

function broadcastBall(matchId, ballDTO, scoreboard) {
  dispatchToMatch(matchId, {
    type: 'ball',
    seq: ballDTO.seq,
    ball: ballDTO,
    scoreboard,
  });
}

function broadcastLeaderboard(matchId, payload) {
  dispatchToMatch(matchId, {
    type: 'leaderboard',
    ...payload,
  });
}

function broadcastCommentary(matchId, payload) {
  dispatchToMatch(matchId, {
    type: 'commentary',
    ...payload,
  });
}

function broadcastChat(matchId, messageDTO) {
  dispatchToMatch(matchId, {
    type: 'chat',
    message: messageDTO,
  });
}

module.exports = {
  attachWebSocketServer,
  broadcastBall,
  broadcastLeaderboard,
  broadcastCommentary,
  broadcastChat,
};
