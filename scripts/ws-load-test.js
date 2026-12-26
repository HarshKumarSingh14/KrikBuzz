/**
 * WebSocket 50-client concurrent load & ordering test for /ws?matchId=demo&since=0.
 *
 * Usage:
 *   node scripts/ws-load-test.js
 *
 * Optional env:
 *   PORT (default 5000), ADMIN_EMAIL, ADMIN_PASSWORD
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('../server/node_modules/dotenv');
const { WebSocket } = require('../server/node_modules/ws');

const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

const PORT = Number(process.env.PORT || 5000);
const BASE_HTTP = process.env.LOAD_TEST_HTTP_URL || `http://127.0.0.1:${PORT}`;
const BASE_WS = process.env.LOAD_TEST_WS_URL || `ws://127.0.0.1:${PORT}/ws`;
const CLIENT_COUNT = Number(process.env.LOAD_TEST_CLIENTS || 50);
const MATCH_ID = 'demo';

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

function connectClient(index, sinceSeq) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${BASE_WS}?matchId=${MATCH_ID}&since=${sinceSeq}`);
    const received = [];

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball') {
          received.push({ seq: msg.seq, receivedAt: Date.now() });
        }
      } catch {
        // ignore non-JSON
      }
    });

    ws.once('open', () => resolve({ index, ws, received }));
    ws.once('error', (err) => reject(new Error(`Client ${index} error: ${err.message}`)));
  });
}

async function run() {
  console.log(`Connecting ${CLIENT_COUNT} concurrent WS clients to ${BASE_WS}?matchId=${MATCH_ID}&since=0...`);

  const matchesRes = await fetchJson(`${BASE_HTTP}/api/matches`);
  assert.equal(matchesRes.status, 200, 'Backend must be running for ws-load-test');
  const demo = matchesRes.data.matches.find((m) => m.id === MATCH_ID);
  assert.ok(demo, 'Match "demo" not found');

  // Connect all 50 clients with since=0 to also exercise replay + live handoff
  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, i) => connectClient(i, 0))
  );

  // Wait briefly for initial replay to finish
  await sleep(400);

  // Authenticate as admin if credentials are available so we can emit a controlled ball
  let emittedSeq = null;
  let emitStart = null;

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const loginRes = await fetchJson(`${BASE_HTTP}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD,
      }),
    });

    if (loginRes.status === 200 && loginRes.data?.token) {
      emitStart = Date.now();
      const stepRes = await fetchJson(`${BASE_HTTP}/api/matches/${MATCH_ID}/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${loginRes.data.token}`,
        },
        body: JSON.stringify({ action: 'step' }),
      });
      assert.equal(stepRes.status, 200, 'Admin simulate step failed');
      emittedSeq = stepRes.data.ball.seq;
    }
  }

  // Fallback: wait for the auto-simulator to emit the next ball if no admin creds in env
  if (emittedSeq === null) {
    const baselineSeq = demo.lastSeq;
    emitStart = Date.now();
    const deadline = emitStart + 4000;
    while (Date.now() < deadline) {
      const firstHit = clients[0].received.find((r) => r.seq > baselineSeq);
      if (firstHit) {
        emittedSeq = firstHit.seq;
        break;
      }
      await sleep(25);
    }
    assert.ok(emittedSeq !== null, 'Timed out waiting for simulator ball');
  }

  // Wait up to 1000ms from emission for all 50 clients to receive emittedSeq
  const deadline = emitStart + 1000;
  while (Date.now() < deadline) {
    const allGotIt = clients.every((c) => c.received.some((r) => r.seq === emittedSeq));
    if (allGotIt) break;
    await sleep(15);
  }

  const latencies = [];
  for (const client of clients) {
    const seqs = client.received.map((r) => r.seq);
    assert.ok(seqs.length >= 1, `Client ${client.index} received 0 balls`);

    // Verify strictly ascending order with no duplicates
    for (let i = 1; i < seqs.length; i++) {
      assert.ok(
        seqs[i] > seqs[i - 1],
        `Client ${client.index} out-of-order/duplicate seq: ${seqs[i - 1]} -> ${seqs[i]}`
      );
    }

    const hit = client.received.find((r) => r.seq === emittedSeq);
    assert.ok(hit, `Client ${client.index} did not receive live ball seq ${emittedSeq}`);
    const latency = hit.receivedAt - emitStart;
    assert.ok(latency < 1000, `Client ${client.index} latency ${latency}ms >= 1000ms`);
    latencies.push(latency);
  }

  for (const client of clients) {
    client.ws.terminate();
  }

  const minMs = Math.min(...latencies);
  const maxMs = Math.max(...latencies);
  const avgMs = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);

  console.log(
    `PASS: ${CLIENT_COUNT}/${CLIENT_COUNT} clients received seq #${emittedSeq} in strict ascending order.`
  );
  console.log(`Latency -> min: ${minMs}ms | avg: ${avgMs}ms | max: ${maxMs}ms (< 1000ms limit)`);
  process.exit(0);
}

run().catch((err) => {
  console.error('WS load test failed:', err);
  process.exit(1);
});
