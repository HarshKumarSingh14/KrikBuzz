const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');
const { WebSocket } = require('ws');

const { connectDB } = require('../src/config/db');
const Match = require('../src/models/Match');
const Ball = require('../src/models/Ball');
const { attachWebSocketServer, broadcastBall } = require('../src/services/wsHub');
const {
  formatOvers,
  computeRunRate,
  computeInningsStats,
} = require('../src/services/scoreboard');
const {
  getBucketForRuns,
  computePredictionPoints,
  checkOverPredictionLock,
} = require('../src/services/predictions');
const { passesNumericGuardrail } = require('../src/services/askMatch');

describe('Scoreboard computation unit tests', () => {
  it('formats overs X.Y counting only legal deliveries', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(7), '1.1');
    assert.equal(formatOvers(120), '20.0');
  });

  it('computes run rate accurately and handles zero legal balls', () => {
    assert.equal(computeRunRate(5, 0), 0);
    assert.equal(computeRunRate(12, 6), 12);
    assert.equal(computeRunRate(10, 3), 20);
    assert.equal(computeRunRate(13, 4), 19.5);
  });

  it('computes exact runs, wickets, overs, and CRR across legal + extra deliveries', () => {
    const balls = [
      { runs: 4, isWicket: false, isLegal: true },  // 0.1 -> 4
      { runs: 1, isWicket: false, isLegal: false }, // wide -> still 0.1 -> 5
      { runs: 5, isWicket: false, isLegal: false }, // no-ball + 4 -> still 0.1 -> 10
      { runs: 0, isWicket: true, isLegal: true },   // 0.2 -> Wicket -> 10/1
      { runs: 6, isWicket: false, isLegal: true },  // 0.3 -> 16/1
    ];
    const stats = computeInningsStats(balls);
    assert.deepEqual(stats, {
      runs: 16,
      wickets: 1,
      legalBalls: 3,
      overs: '0.3',
      currentRunRate: 32,
    });
  });
});

describe('Prediction locking & scoring unit tests', () => {
  it('maps over runs to exact buckets', () => {
    assert.equal(getBucketForRuns(0), '0-5');
    assert.equal(getBucketForRuns(5), '0-5');
    assert.equal(getBucketForRuns(6), '6-10');
    assert.equal(getBucketForRuns(10), '6-10');
    assert.equal(getBucketForRuns(11), '11+');
    assert.equal(getBucketForRuns(24), '11+');
  });

  it('awards 10 for exact, 3 for adjacent, 0 otherwise', () => {
    assert.equal(computePredictionPoints('0-5', '0-5'), 10);
    assert.equal(computePredictionPoints('0-5', '6-10'), 3);
    assert.equal(computePredictionPoints('0-5', '11+'), 0);

    assert.equal(computePredictionPoints('6-10', '0-5'), 3);
    assert.equal(computePredictionPoints('6-10', '6-10'), 10);
    assert.equal(computePredictionPoints('6-10', '11+'), 3);

    assert.equal(computePredictionPoints('11+', '0-5'), 0);
    assert.equal(computePredictionPoints('11+', '6-10'), 3);
    assert.equal(computePredictionPoints('11+', '11+'), 10);
  });

  it('locks predictions for completed matches and past innings', async () => {
    const completed = await checkOverPredictionLock(
      { matchId: 'm1', status: 'completed', currentInnings: 2, maxOvers: 20 },
      2,
      5
    );
    assert.equal(completed.locked, true);

    const pastInnings = await checkOverPredictionLock(
      { matchId: 'm1', status: 'live', currentInnings: 2, maxOvers: 20 },
      1,
      19
    );
    assert.equal(pastInnings.locked, true);
  });
});

describe('Ask the Match numeric guardrail', () => {
  it('allows numbers grounded in match facts and blocks invented numbers', () => {
    const facts = {
      currentScore: { runs: 42, wickets: 1, overs: '4.3', currentRunRate: 9.33 },
      topScorer: { name: 'Virat Kohli', runs: 25, balls: 14 },
    };
    assert.equal(
      passesNumericGuardrail('Virat Kohli leads with 25 runs off 14 balls; score is 42/1 (4.3 ov).', facts),
      true
    );
    assert.equal(
      passesNumericGuardrail('Virat Kohli leads with 99 runs and score is 42/1.', facts),
      false
    );
  });
});

describe('WebSocket duplicate-seq replay & live handoff ordering', () => {
  const testMatchId = `ws_unit_${Date.now()}`;
  let server;
  let port;

  before(async () => {
    await connectDB();
    await Match.create({
      matchId: testMatchId,
      title: 'WS Unit Match',
      format: 'T20',
      maxOvers: 20,
      maxWickets: 10,
      status: 'live',
      currentCycle: 1,
      currentInnings: 1,
      lastSeq: 5,
      teams: {
        teamA: { name: 'Team A', shortName: 'TA', players: ['A1', 'A2'] },
        teamB: { name: 'Team B', shortName: 'TB', players: ['B1', 'B2'] },
      },
    });

    await Ball.insertMany(
      [1, 2, 3, 4, 5].map((seq) => ({
        matchId: testMatchId,
        cycle: 1,
        seq,
        innings: 1,
        over: 0,
        ballInOver: seq,
        batsman: 'A1',
        bowler: 'B1',
        runs: 1,
        batterRuns: 1,
        extraRuns: 0,
        extras: null,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        timestamp: new Date(),
        commentary: null,
      }))
    );

    server = http.createServer();
    attachWebSocketServer(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = server.address().port;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await Ball.deleteMany({ matchId: testMatchId });
    await Match.deleteOne({ matchId: testMatchId });
    await mongoose.disconnect();
  });

  it('replays balls strictly > since in ascending order without duplicates during live handoff', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=${testMatchId}&since=2`);
    const receivedSeqs = [];

    await new Promise((resolve, reject) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball') {
          receivedSeqs.push(msg.seq);
        }
      });
      ws.once('open', resolve);
      ws.once('error', reject);
    });

    // Broadcast overlapping seq 4 (should be deduplicated) and new seq 6 immediately
    broadcastBall(
      testMatchId,
      { seq: 4, innings: 1, over: 0, ballInOver: 4, runs: 1 },
      null
    );
    broadcastBall(
      testMatchId,
      { seq: 6, innings: 1, over: 0, ballInOver: 6, runs: 4 },
      null
    );

    await new Promise((r) => setTimeout(r, 250));
    ws.close();

    assert.deepEqual(receivedSeqs, [3, 4, 5, 6]);
    assert.equal(new Set(receivedSeqs).size, receivedSeqs.length);
  });
});
