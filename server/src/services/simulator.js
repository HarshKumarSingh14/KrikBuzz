const Match = require('../models/Match');
const Ball = require('../models/Ball');
const env = require('../config/env');
const { computeInningsStats, buildMatchScoreboard } = require('./scoreboard');
const { scoreCompletedOver, getMatchLeaderboard } = require('./predictions');
const { generateBallCommentary } = require('./commentary');
const { broadcastBall, broadcastLeaderboard, broadcastCommentary } = require('./wsHub');

const DEMO_MATCH_ID = 'demo';

const DEFAULT_DEMO_MATCH = {
  matchId: DEMO_MATCH_ID,
  title: 'India vs Australia — T20 Live',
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
      players: [
        'Rohit Sharma',
        'Yashasvi Jaiswal',
        'Virat Kohli',
        'Suryakumar Yadav',
        'Rishabh Pant',
        'Hardik Pandya',
        'Ravindra Jadeja',
        'Axar Patel',
        'Kuldeep Yadav',
        'Jasprit Bumrah',
        'Arshdeep Singh',
      ],
    },
    teamB: {
      name: 'Australia',
      shortName: 'AUS',
      players: [
        'Travis Head',
        'Mitchell Marsh',
        'Steve Smith',
        'Glenn Maxwell',
        'Marcus Stoinis',
        'Josh Inglis',
        'Tim David',
        'Pat Cummins',
        'Mitchell Starc',
        'Adam Zampa',
        'Josh Hazlewood',
      ],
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
};

const BOWLER_INDICES_BY_TEAM = {
  0: [5, 6, 7, 8, 9, 10], // India bowlers
  1: [3, 4, 7, 8, 9, 10], // Australia bowlers
};

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'run-out', 'stumped'];

const activeIntervals = new Map();
const matchLocks = new Map();

function withMatchLock(matchId, fn) {
  const prev = matchLocks.get(matchId) || Promise.resolve();
  const next = prev.then(fn, fn);
  matchLocks.set(
    matchId,
    next.finally(() => {
      if (matchLocks.get(matchId) === next) {
        matchLocks.delete(matchId);
      }
    })
  );
  return next;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickNextBowler(bowlingTeamIndex, currentBowlerIndex) {
  const pool = BOWLER_INDICES_BY_TEAM[bowlingTeamIndex] || [6, 7, 8, 9, 10];
  const candidates = pool.filter((idx) => idx !== currentBowlerIndex);
  return pickRandom(candidates.length > 0 ? candidates : pool);
}

function rollDeliveryOutcome() {
  const roll = Math.random();

  // ~4% wide
  if (roll < 0.04) {
    return {
      extras: 'wide',
      isLegal: false,
      extraRuns: 1,
      batterRuns: 0,
      runs: 1,
      isWicket: false,
      wicketType: null,
    };
  }

  // ~2% no-ball
  if (roll < 0.06) {
    const batRoll = Math.random();
    const batterRuns = batRoll < 0.55 ? 0 : batRoll < 0.85 ? 1 : 4;
    return {
      extras: 'no-ball',
      isLegal: false,
      extraRuns: 1,
      batterRuns,
      runs: 1 + batterRuns,
      isWicket: false,
      wicketType: null,
    };
  }

  // ~4.7% wicket on legal delivery
  if (roll < 0.107) {
    return {
      extras: null,
      isLegal: true,
      extraRuns: 0,
      batterRuns: 0,
      runs: 0,
      isWicket: true,
      wicketType: pickRandom(WICKET_TYPES),
    };
  }

  // Remaining ~89.3% legal scoring/dot balls
  const runRoll = Math.random();
  let batterRuns = 0;
  if (runRoll < 0.34) batterRuns = 0;
  else if (runRoll < 0.70) batterRuns = 1;
  else if (runRoll < 0.80) batterRuns = 2;
  else if (runRoll < 0.82) batterRuns = 3;
  else if (runRoll < 0.94) batterRuns = 4;
  else batterRuns = 6;

  return {
    extras: null,
    isLegal: true,
    extraRuns: 0,
    batterRuns,
    runs: batterRuns,
    isWicket: false,
    wicketType: null,
  };
}

async function ensureDemoMatch() {
  const existing = await Match.findOne({ matchId: DEMO_MATCH_ID });
  if (existing) {
    if (existing.currentCycle > 2) {
      await Ball.deleteMany({
        matchId: DEMO_MATCH_ID,
        cycle: { $lt: existing.currentCycle - 1 },
      });
    }
    return existing;
  }
  return Match.create(DEFAULT_DEMO_MATCH);
}

async function generateNextBall(matchId) {
  return withMatchLock(matchId, async () => {
    let match = await Match.findOne({ matchId });
    if (!match) {
      return null;
    }

    // If previous match cycle ended, loop seamlessly into a fresh cycle
    if (match.status === 'completed') {
      match.currentCycle += 1;
      match.currentInnings = 1;
      match.status = 'live';
      match.state = {
        battingTeamIndex: 0,
        strikerIndex: 0,
        nonStrikerIndex: 1,
        nextBatterIndex: 2,
        bowlerIndex: pickNextBowler(1, null),
        lastBowlerIndex: null,
        target: null,
        result: null,
      };
      await match.save();
      if (match.currentCycle > 2) {
        Ball.deleteMany({
          matchId: match.matchId,
          cycle: { $lt: match.currentCycle - 1 },
        }).catch(() => {});
      }
    } else if (match.status === 'scheduled') {
      match.status = 'live';
      await match.save();
    }

    const inningsBalls = await Ball.find({
      matchId: match.matchId,
      cycle: match.currentCycle,
      innings: match.currentInnings,
    })
      .select('runs isWicket isLegal')
      .lean();

    const stats = computeInningsStats(inningsBalls);
    const over = Math.floor(stats.legalBalls / 6);
    const deliveryCycle = match.currentCycle;
    const deliveryInnings = match.currentInnings;

    const outcome = rollDeliveryOutcome();
    const ballInOver = outcome.isLegal ? (stats.legalBalls % 6) + 1 : null;

    const battingTeam = match.state.battingTeamIndex === 0 ? match.teams.teamA : match.teams.teamB;
    const bowlingTeamIndex = match.state.battingTeamIndex === 0 ? 1 : 0;
    const bowlingTeam = bowlingTeamIndex === 0 ? match.teams.teamA : match.teams.teamB;

    const batsman = battingTeam.players[match.state.strikerIndex] || battingTeam.players[0];
    const nonStriker = battingTeam.players[match.state.nonStrikerIndex] || battingTeam.players[1];
    const bowler = bowlingTeam.players[match.state.bowlerIndex] || bowlingTeam.players[9];

    // Atomically reserve strictly increasing seq for this match
    const updatedCounter = await Match.findOneAndUpdate(
      { matchId: match.matchId },
      { $inc: { lastSeq: 1 } },
      { new: true }
    );

    const ball = await Ball.create({
      matchId: match.matchId,
      cycle: match.currentCycle,
      seq: updatedCounter.lastSeq,
      innings: match.currentInnings,
      over,
      ballInOver,
      batsman,
      nonStriker,
      bowler,
      runs: outcome.runs,
      batterRuns: outcome.batterRuns,
      extraRuns: outcome.extraRuns,
      extras: outcome.extras,
      isLegal: outcome.isLegal,
      isWicket: outcome.isWicket,
      wicketType: outcome.wicketType,
      dismissedPlayer: outcome.isWicket ? batsman : null,
      timestamp: new Date(),
      commentary: null,
    });

    // Update live batting/bowling state for next delivery
    const newRuns = stats.runs + outcome.runs;
    const newWickets = stats.wickets + (outcome.isWicket ? 1 : 0);
    const newLegalBalls = stats.legalBalls + (outcome.isLegal ? 1 : 0);

    let { strikerIndex, nonStrikerIndex, nextBatterIndex, bowlerIndex, lastBowlerIndex } = match.state;

    if (outcome.isWicket && newWickets < match.maxWickets && nextBatterIndex < battingTeam.players.length) {
      strikerIndex = nextBatterIndex;
      nextBatterIndex += 1;
    } else if (outcome.batterRuns % 2 === 1) {
      [strikerIndex, nonStrikerIndex] = [nonStrikerIndex, strikerIndex];
    }

    if (outcome.isLegal && newLegalBalls % 6 === 0) {
      [strikerIndex, nonStrikerIndex] = [nonStrikerIndex, strikerIndex];
      lastBowlerIndex = bowlerIndex;
      bowlerIndex = pickNextBowler(bowlingTeamIndex, bowlerIndex);
    }

    match.lastSeq = updatedCounter.lastSeq;
    match.state.strikerIndex = strikerIndex;
    match.state.nonStrikerIndex = nonStrikerIndex;
    match.state.nextBatterIndex = nextBatterIndex;
    match.state.bowlerIndex = bowlerIndex;
    match.state.lastBowlerIndex = lastBowlerIndex;

    const inningsEnded =
      newWickets >= match.maxWickets || newLegalBalls >= match.maxOvers * 6;

    if (match.currentInnings === 1 && inningsEnded) {
      match.currentInnings = 2;
      match.state.battingTeamIndex = 1;
      match.state.strikerIndex = 0;
      match.state.nonStrikerIndex = 1;
      match.state.nextBatterIndex = 2;
      match.state.bowlerIndex = pickNextBowler(0, null);
      match.state.lastBowlerIndex = null;
      match.state.target = newRuns + 1;
    } else if (match.currentInnings === 2) {
      const target = match.state.target || 0;
      if (newRuns >= target) {
        const wicketsLeft = match.maxWickets - newWickets;
        match.status = 'completed';
        match.state.result = `${match.teams.teamB.name} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
      } else if (inningsEnded) {
        match.status = 'completed';
        if (newRuns === target - 1) {
          match.state.result = 'Match tied';
        } else {
          const runsMargin = target - 1 - newRuns;
          match.state.result = `${match.teams.teamA.name} won by ${runsMargin} run${runsMargin === 1 ? '' : 's'}`;
        }
      }
    }

    await match.save();

    const overCompleted = (outcome.isLegal && newLegalBalls % 6 === 0) || inningsEnded;
    let overScoreResult = null;
    let updatedLeaderboard = null;

    if (overCompleted) {
      overScoreResult = await scoreCompletedOver(
        match.matchId,
        deliveryCycle,
        deliveryInnings,
        over
      );
      updatedLeaderboard = await getMatchLeaderboard(match.matchId, deliveryCycle);
    }

    const ballDTO = ball.toDTO();
    const matchSnapshot = await buildMatchScoreboard(match);

    broadcastBall(match.matchId, ballDTO, matchSnapshot);

    // Non-blocking background AI commentary generation + WS update
    generateBallCommentary(ballDTO, matchSnapshot)
      .then(async (commentary) => {
        await Ball.updateOne(
          { matchId: ballDTO.matchId, seq: ballDTO.seq },
          { $set: { commentary } }
        );
        broadcastCommentary(ballDTO.matchId, {
          matchId: ballDTO.matchId,
          seq: ballDTO.seq,
          commentary,
        });
      })
      .catch((err) => {
        console.error(`Commentary error for seq ${ballDTO.seq}:`, err.message);
      });

    if (overCompleted && updatedLeaderboard) {
      broadcastLeaderboard(match.matchId, {
        matchId: match.matchId,
        cycle: deliveryCycle,
        innings: deliveryInnings,
        over,
        actualRuns: overScoreResult.actualRuns,
        actualBucket: overScoreResult.actualBucket,
        leaderboard: updatedLeaderboard,
      });
    }

    return { ball: ballDTO, match, matchSnapshot, overCompleted };
  });
}

function isSimulationRunning(matchId) {
  return activeIntervals.has(matchId);
}

function startSimulation(matchId, intervalMs = env.simulatorIntervalMs) {
  if (activeIntervals.has(matchId)) {
    return false;
  }

  const timer = setInterval(() => {
    generateNextBall(matchId).catch((err) => {
      console.error(`Simulator error for match "${matchId}":`, err.message);
    });
  }, intervalMs);

  activeIntervals.set(matchId, timer);
  return true;
}

function stopSimulation(matchId) {
  const timer = activeIntervals.get(matchId);
  if (!timer) {
    return false;
  }
  clearInterval(timer);
  activeIntervals.delete(matchId);
  return true;
}

function stopAllSimulations() {
  for (const timer of activeIntervals.values()) {
    clearInterval(timer);
  }
  activeIntervals.clear();
}

module.exports = {
  DEMO_MATCH_ID,
  ensureDemoMatch,
  generateNextBall,
  startSimulation,
  stopSimulation,
  isSimulationRunning,
  stopAllSimulations,
};
