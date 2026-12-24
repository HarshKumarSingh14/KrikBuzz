const Ball = require('../models/Ball');

function formatOvers(legalBalls) {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInOver = legalBalls % 6;
  return `${completedOvers}.${ballsInOver}`;
}

function computeRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) {
    return 0;
  }
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

function computeInningsStats(balls) {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;

  for (const ball of balls) {
    runs += ball.runs;
    if (ball.isWicket) {
      wickets += 1;
    }
    if (ball.isLegal) {
      legalBalls += 1;
    }
  }

  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    currentRunRate: computeRunRate(runs, legalBalls),
  };
}

async function buildMatchScoreboard(match) {
  const balls = await Ball.find({
    matchId: match.matchId,
    cycle: match.currentCycle,
  })
    .sort({ seq: 1 })
    .lean();

  const innings1Balls = [];
  const innings2Balls = [];
  for (const ball of balls) {
    if (ball.innings === 1) {
      innings1Balls.push(ball);
    } else if (ball.innings === 2) {
      innings2Balls.push(ball);
    }
  }

  const innings1Stats = computeInningsStats(innings1Balls);
  const innings2Stats =
    match.currentInnings === 2 || innings2Balls.length > 0
      ? computeInningsStats(innings2Balls)
      : null;

  const activeStats = match.currentInnings === 2 && innings2Stats ? innings2Stats : innings1Stats;

  const teamA = match.teams.teamA;
  const teamB = match.teams.teamB;
  const battingTeam = match.state.battingTeamIndex === 0 ? teamA : teamB;
  const bowlingTeam = match.state.battingTeamIndex === 0 ? teamB : teamA;

  const striker = battingTeam.players[match.state.strikerIndex] || battingTeam.players[0];
  const nonStriker = battingTeam.players[match.state.nonStrikerIndex] || battingTeam.players[1];
  const bowler = bowlingTeam.players[match.state.bowlerIndex] || bowlingTeam.players[bowlingTeam.players.length - 1];

  let requiredRunRate = null;
  if (match.currentInnings === 2 && match.state.target != null) {
    const remainingRuns = Math.max(0, match.state.target - activeStats.runs);
    const remainingBalls = Math.max(0, match.maxOvers * 6 - activeStats.legalBalls);
    if (remainingRuns === 0) {
      requiredRunRate = 0;
    } else if (remainingBalls > 0) {
      requiredRunRate = Number(((remainingRuns * 6) / remainingBalls).toFixed(2));
    }
  }

  return {
    id: match.matchId,
    title: match.title,
    format: match.format,
    status: match.status,
    currentCycle: match.currentCycle,
    currentInnings: match.currentInnings,
    maxOvers: match.maxOvers,
    maxWickets: match.maxWickets,
    lastSeq: match.lastSeq,
    teams: {
      teamA: { name: teamA.name, shortName: teamA.shortName },
      teamB: { name: teamB.name, shortName: teamB.shortName },
    },
    scoreboard: {
      battingTeam: battingTeam.name,
      battingTeamShort: battingTeam.shortName,
      bowlingTeam: bowlingTeam.name,
      bowlingTeamShort: bowlingTeam.shortName,
      innings: match.currentInnings,
      runs: activeStats.runs,
      wickets: activeStats.wickets,
      overs: activeStats.overs,
      legalBalls: activeStats.legalBalls,
      currentRunRate: activeStats.currentRunRate,
      target: match.state.target,
      requiredRunRate,
      striker,
      nonStriker,
      bowler,
      innings1: {
        battingTeam: teamA.name,
        battingTeamShort: teamA.shortName,
        ...innings1Stats,
      },
      innings2: innings2Stats
        ? {
            battingTeam: teamB.name,
            battingTeamShort: teamB.shortName,
            ...innings2Stats,
          }
        : null,
    },
    result: match.state.result,
  };
}

module.exports = {
  formatOvers,
  computeRunRate,
  computeInningsStats,
  buildMatchScoreboard,
};
