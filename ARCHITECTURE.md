# Krikbuzz Live — Architecture

## System Architecture

```mermaid
flowchart LR
    Client["Mobile-First React Client\n(Vite + Tailwind + useMatchSocket)"]
    API["Express REST API\n(Auth, Matches, Predictions, Chat, Ask)"]
    WSHub["Native ws Hub (/ws)\nReplay Buffer + Live Fan-Out"]
    Sim["Ball Simulator\n(2.75s Tick + Innings/Cycle Loop)"]
    DB[("MongoDB\nUsers, Matches, Balls,\nPredictions, ChatMessages")]
    Gemini["Google Gemini API\n(Commentary, Moderation, Ask Q&A)"]

    Client -- "HTTPS / REST (JWT Bearer)" --> API
    Client <-- "WebSocket /ws?matchId=demo&since=seq" --> WSHub
    API --> DB
    API -- "Broadcast chat" --> WSHub
    API -- "Moderation & Grounded Q&A" --> Gemini
    Sim -- "Atomic seq + Ball + Over Score" --> DB
    Sim -- "Immediate ball & leaderboard" --> WSHub
    Sim -. "Async non-blocking commentary" .-> Gemini
    Gemini -. "Save commentary + broadcast update" .-> WSHub
```

---

## Data Model & Indexes

| Collection | Key Fields | Critical Indexes & Constraints |
| --- | --- | --- |
| **Users** | `email`, `passwordHash` (`bcrypt`), `name`, `role` (`fan` \| `admin`), `timestamps` | `email` unique index |
| **Matches** | `matchId` (e.g. `demo`), `title`, `format`, `maxOvers`, `maxWickets`, `status`, `currentCycle`, `currentInnings`, `lastSeq`, `teams`, `state` (striker, non-striker, bowler, target, result) | `matchId` unique index |
| **Balls** | `matchId`, `cycle`, `seq`, `innings`, `over`, `ballInOver` (`1..6` legal, `null` extras), `batsman`, `nonStriker`, `bowler`, `runs`, `batterRuns`, `extraRuns`, `extras` (`wide` \| `no-ball` \| `null`), `isLegal`, `isWicket`, `wicketType`, `timestamp`, `commentary` | `{ matchId: 1, seq: 1 }` **unique** compound index; `{ matchId: 1, cycle: 1, innings: 1, seq: 1 }` for scoreboard queries |
| **Predictions** | `matchId`, `cycle`, `userId`, `userName`, `innings`, `over`, `bucket` (`0-5` \| `6-10` \| `11+`), `status` (`pending` \| `scored`), `actualRuns`, `actualBucket`, `points`, `scoredAt` | `{ matchId: 1, cycle: 1, userId: 1, innings: 1, over: 1 }` **unique** compound index preventing duplicate predictions under race conditions |
| **ChatMessages** | `matchId`, `userId`, `userName`, `userRole`, `text`, `timestamp` | `{ matchId: 1, timestamp: -1 }` for fast recent-history retrieval |

---

## Key Design Trade-Offs

1. **Native `ws` vs. Socket.IO**:
   - Chosen native `ws` for minimal framing overhead, predictable query-string handshake (`/ws?matchId=demo&since=<seq>`), and explicit control over replay-to-live buffering without Socket.IO room/polling abstractions.
   - Trade-off: Reconnect with exponential backoff (`1s` → `15s`) and deduplication (`lastSeqRef`) are implemented explicitly in `client/src/hooks/useMatchSocket.js`.

2. **Non-Blocking Async AI Commentary**:
   - Live ball broadcasts never wait on external LLM latency. `generateNextBall` commits the ball (`commentary: null`), broadcasts `"type": "ball"` immediately (`<50ms`), and fires `generateBallCommentary` asynchronously in the background, persisting the text and pushing `"type": "commentary"` with the matching `seq`.
   - Trade-off: Clients briefly render `"Generating AI commentary…"` before the commentary packet arrives, guaranteeing sub-second scoreboard updates even if Gemini throttles or times out.

3. **DB-Computed Match Facts + Guardrails vs. Raw Ball-Log Prompting**:
   - `POST /api/matches/:id/ask` computes exact totals (`topScorer`, `topWicketTaker`, `activePartnership`, `extras`, `boundaries`, `recentOvers`) in Node from MongoDB first rather than stuffing raw ball documents into the LLM context.
   - Trade-off: Slightly more deterministic aggregation code in `matchFacts.js`, but eliminates LLM arithmetic errors and enforces strict scope boundaries.

4. **Monotonic `seq` + `currentCycle` for Always-Live Demo Looping**:
   - Because `demo` loops indefinitely when a 2-innings match completes, resetting `seq` back to `1` would break clients reconnecting with `?since=<lastSeq>`. Instead, `lastSeq` increments monotonically across cycles while `currentCycle` scopes the active scoreboard and over predictions.

---

## Architectural Walkthrough

### 1. How a Reconnecting Fan Gets Missed Balls Without Gaps or Duplicates
- **Server side (`server/src/services/wsHub.js`)**:
  1. Immediately upon connection to `/ws?matchId=<id>&since=<seq>`, the server registers the socket in `clientsByMatch` with `state: 'replaying'`, `lastSentSeq: sinceSeq`, and an empty `buffer: []` **before** awaiting MongoDB.
  2. Any live ball or commentary/leaderboard broadcast arriving while the DB query is in flight is appended to that client's `buffer`.
  3. The server queries `Ball.find({ matchId, seq: { $gt: sinceSeq } }).sort({ seq: 1 })` and emits each ball, advancing `client.lastSentSeq`.
  4. Once replay finishes, the server synchronously drains `client.buffer`, skipping any `"type": "ball"` message where `msg.seq <= client.lastSentSeq`, then flips `client.state = 'live'`. Because Node executes synchronous buffer drain + state flip without yielding, no ball can be missed or sent twice.
- **Client side (`client/src/hooks/useMatchSocket.js`)**:
  - Tracks `lastSeqRef` and `seenSeqsRef`, reconnects with exponential backoff passing `&since=${lastSeqRef.current}`, and ignores any packet with `seq <= lastSeqRef.current`.

### 2. How the AI Is Prevented From Inventing Stats
1. **Pre-computed Ground Truth**: `server/src/services/matchFacts.js` aggregates exact integer/decimal facts directly from stored `Ball` records (counting only legal deliveries for overs/economy, excluding wides from balls faced, and excluding run-outs from bowler wickets).
2. **Out-of-Scope Rejection**: `askMatch.js` checks common non-match queries (weather, pitch, stadium, player age/career, future match winner) before calling the LLM and returns an explicit refusal.
3. **Strict Prompt + Zero Temperature**: Gemini receives only the verified facts JSON with `temperature: 0` and instructions to refuse anything absent from the JSON.
4. **Numeric Post-Check Guardrail (`passesNumericGuardrail`)**: Every number in the LLM response is matched against numbers extracted from the verified `facts` JSON; if any ungrounded number appears, the LLM response is discarded in favor of the deterministic grounded responder (`buildDeterministicAnswer`).

### 3. What Breaks First at 100,000 Concurrent Fans & How to Scale It
- **What breaks first**:
  1. **Single-Process WebSocket Fan-Out & Event Loop**: Broadcasting JSON `100,000` times inside one Node.js loop blocks the event loop for seconds, breaching the `<1s` delivery SLA and hitting OS file-descriptor/socket limits.
  2. **Per-Connection MongoDB Replay Queries**: Reconnect storms (e.g., after a brief network blip) would send `100,000` concurrent `Ball.find({ matchId, seq: { $gt } })` queries to MongoDB.
  3. **In-Memory State**: `clientsByMatch`, `activeIntervals`, and the chat sliding-window `hitsByUser` rate limiter live in single-process RAM, preventing horizontal scaling.
- **How to scale it**:
  1. **Horizontal WebSocket Gateways + Redis Pub/Sub**: Run stateless WS gateway nodes behind an L7 load balancer; have the Ball Simulator / API publish serialized ball, commentary, chat, and leaderboard frames once to Redis Pub/Sub (or Kafka/NATS), and let each WS node fan out to its local ~5k–10k sockets.
  2. **Redis Replay Cache**: Cache the latest `N` serialized ball frames (e.g., Redis Sorted Set keyed by `seq`) so reconnect replays serve from memory in sub-millisecond time without touching MongoDB; fall back to MongoDB read replicas only for deep historical replays.
  3. **Shared Rate Limiting & Leaderboard Cache**: Move the `5 req / 10s` chat rate limiter to Redis (`INCR`/`EXPIRE` or Lua sliding window) and cache computed scoreboards/leaderboards in Redis per ball/over.
  4. **Pre-Serialization & Batching**: `JSON.stringify` each broadcast frame once per event before iterating sockets, and use `uWebSockets.js` or clustered Node workers to saturate multi-core CPUs.
