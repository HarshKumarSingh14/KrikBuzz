const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');

const app = require('../src/app');
const { connectDB } = require('../src/config/db');
const User = require('../src/models/User');
const Match = require('../src/models/Match');
const Ball = require('../src/models/Ball');
const Prediction = require('../src/models/Prediction');
const ChatMessage = require('../src/models/ChatMessage');
const { attachWebSocketServer } = require('../src/services/wsHub');
const { stopSimulation } = require('../src/services/simulator');

describe('Day 4 API Contract Tests', () => {
  const suffix = Date.now();
  const testMatchId = `contract_match_${suffix}`;
  const adminEmail = `contract_admin_${suffix}@krikbuzz.local`;
  const fanEmail = `contract_fan_${suffix}@krikbuzz.local`;
  const password = 'ContractPass123!';

  let server;
  let baseUrl;
  let adminToken;
  let fanToken;

  async function req(method, urlPath, { body, token } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  }

  before(async () => {
    await connectDB();
    await Promise.all([Prediction.syncIndexes(), ChatMessage.syncIndexes()]);

    const passwordHash = await bcrypt.hash(password, 10);
    await User.create({
      email: adminEmail,
      passwordHash,
      name: 'Contract Admin',
      role: 'admin',
    });

    await Match.create({
      matchId: testMatchId,
      title: 'Contract Test Match',
      format: 'T20',
      maxOvers: 20,
      maxWickets: 10,
      status: 'live',
      currentCycle: 1,
      currentInnings: 1,
      lastSeq: 0,
      teams: {
        teamA: {
          name: 'India',
          shortName: 'IND',
          players: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11'],
        },
        teamB: {
          name: 'Australia',
          shortName: 'AUS',
          players: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9', 'Q10', 'Q11'],
        },
      },
      state: {
        battingTeamIndex: 0,
        strikerIndex: 0,
        nonStrikerIndex: 1,
        nextBatterIndex: 2,
        bowlerIndex: 7,
        lastBowlerIndex: null,
        target: null,
        result: null,
      },
    });

    server = http.createServer(app);
    attachWebSocketServer(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    stopSimulation(testMatchId);
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await Promise.all([
      Ball.deleteMany({ matchId: testMatchId }),
      Prediction.deleteMany({ matchId: testMatchId }),
      ChatMessage.deleteMany({ matchId: testMatchId }),
      Match.deleteOne({ matchId: testMatchId }),
      User.deleteMany({ email: { $in: [adminEmail, fanEmail] } }),
    ]);
    await mongoose.disconnect();
  });

  it('GET /api/health returns { status: "ok" }', async () => {
    const res = await req('GET', '/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.data, { status: 'ok' });
  });

  it('POST /api/auth/signup & POST /api/auth/login work with role enforcement', async () => {
    const signup = await req('POST', '/api/auth/signup', {
      body: { email: fanEmail, password, name: 'Contract Fan', role: 'admin' },
    });
    assert.equal(signup.status, 201);
    assert.ok(signup.data.token);
    assert.equal(signup.data.user.email, fanEmail);
    assert.equal(signup.data.user.name, 'Contract Fan');
    assert.equal(signup.data.user.role, 'fan');
    fanToken = signup.data.token;

    const fanLogin = await req('POST', '/api/auth/login', {
      body: { email: fanEmail, password },
    });
    assert.equal(fanLogin.status, 200);
    assert.equal(fanLogin.data.user.role, 'fan');

    const adminLogin = await req('POST', '/api/auth/login', {
      body: { email: adminEmail, password },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');
    adminToken = adminLogin.data.token;
  });

  it('POST /api/matches/:id/simulate enforces 401/403 and allows admin', async () => {
    const unauth = await req('POST', `/api/matches/${testMatchId}/simulate`, {
      body: { action: 'step' },
    });
    assert.equal(unauth.status, 401);

    const fanForbidden = await req('POST', `/api/matches/${testMatchId}/simulate`, {
      token: fanToken,
      body: { action: 'step' },
    });
    assert.equal(fanForbidden.status, 403);

    const adminAllowed = await req('POST', `/api/matches/${testMatchId}/simulate`, {
      token: adminToken,
      body: { action: 'step' },
    });
    assert.equal(adminAllowed.status, 200);
    assert.equal(adminAllowed.data.ball.seq, 1);
  });

  it('GET /api/matches & GET /api/matches/:id/balls?since=<seq> return exact state and ascending balls', async () => {
    await req('POST', `/api/matches/${testMatchId}/simulate`, {
      token: adminToken,
      body: { action: 'step' },
    });

    const matchesRes = await req('GET', '/api/matches');
    assert.equal(matchesRes.status, 200);
    const m = matchesRes.data.matches.find((x) => x.id === testMatchId);
    assert.ok(m);
    assert.equal(m.lastSeq, 2);
    assert.ok(typeof m.scoreboard.runs === 'number');
    assert.ok(typeof m.scoreboard.overs === 'string');

    const ballsRes = await req('GET', `/api/matches/${testMatchId}/balls?since=1`);
    assert.equal(ballsRes.status, 200);
    assert.equal(ballsRes.data.balls.length, 1);
    assert.equal(ballsRes.data.balls[0].seq, 2);
  });

  it('POST /api/matches/:id/predictions handles valid, duplicate, and locked overs, and updates leaderboard', async () => {
    // Over 0 already started (2 balls bowled), so over 0 must be locked (409)
    const locked = await req('POST', `/api/matches/${testMatchId}/predictions`, {
      token: fanToken,
      body: { innings: 1, over: 0, bucket: '0-5' },
    });
    assert.equal(locked.status, 409);

    // Over 1 is open -> 201
    const valid = await req('POST', `/api/matches/${testMatchId}/predictions`, {
      token: fanToken,
      body: { innings: 1, over: 1, bucket: '6-10' },
    });
    assert.equal(valid.status, 201);

    // Duplicate for over 1 -> 409
    const duplicate = await req('POST', `/api/matches/${testMatchId}/predictions`, {
      token: fanToken,
      body: { innings: 1, over: 1, bucket: '11+' },
    });
    assert.equal(duplicate.status, 409);

    // Complete over 0 and over 1 so prediction gets scored automatically
    for (let i = 0; i < 16; i++) {
      const s = await req('POST', `/api/matches/${testMatchId}/simulate`, {
        token: adminToken,
        body: { action: 'step' },
      });
      if (s.data.match.scoreboard.legalBalls >= 12) break;
    }

    const lb = await req('GET', `/api/matches/${testMatchId}/leaderboard`);
    assert.equal(lb.status, 200);
    assert.ok(Array.isArray(lb.data.leaderboard));
    assert.equal(lb.data.leaderboard.length, 1);
    assert.equal(lb.data.leaderboard[0].scoredCount, 1);
  });

  it('POST /api/matches/:id/chat handles normal, 422 moderation block, and 429 rate limit', async () => {
    const clean = await req('POST', `/api/matches/${testMatchId}/chat`, {
      token: fanToken,
      body: { text: 'What an awesome match!' },
    });
    assert.equal(clean.status, 201);

    const abusive = await req('POST', `/api/matches/${testMatchId}/chat`, {
      token: fanToken,
      body: { text: 'You are a fucking idiot' },
    });
    assert.equal(abusive.status, 422);

    // Send messages until 429 hits (limit: 5 per 10s; 2 requests already sent above)
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      const r = await req('POST', `/api/matches/${testMatchId}/chat`, {
        token: fanToken,
        body: { text: `Go team ${i}!` },
      });
      statuses.push(r.status);
    }
    assert.ok(statuses.includes(429), `Expected 429 rate limit in ${statuses}`);
  });

  it('POST /api/matches/:id/ask returns grounded stats and refuses unanswerable questions', async () => {
    const grounded = await req('POST', `/api/matches/${testMatchId}/ask`, {
      body: { question: 'Who is the top scorer?' },
    });
    assert.equal(grounded.status, 200);
    assert.ok(typeof grounded.data.answer === 'string' && grounded.data.answer.length > 0);

    const refusal = await req('POST', `/api/matches/${testMatchId}/ask`, {
      body: { question: 'What is the weather at the stadium?' },
    });
    assert.equal(refusal.status, 200);
    assert.match(refusal.data.answer, /not available|cannot answer/i);
  });
});
