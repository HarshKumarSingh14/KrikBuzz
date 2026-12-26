const Ball = require('../models/Ball');
const { buildMatchScoreboard, formatOvers, computeRunRate } = require('./scoreboard');

function computeInningsDetailedStats(balls, teamName) {
  const batterMap = new Map();
  const bowlerMap = new Map();
  const overMap = new Map();

  let extrasTotal = 0;
  let wides = 0;
  let noBalls = 0;
  let fours = 0;
  let sixes = 0;

  let partnershipRuns = 0;
  let partnershipBalls = 0;

  for (const ball of balls) {
    // Batter record
    if (!batterMap.has(ball.batsman)) {
      batterMap.set(ball.batsman, {
        name: ball.batsman,
        team: teamName,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        wicketType: null,
      });
    }
    const batter = batterMap.get(ball.batsman);
    batter.runs += ball.batterRuns;
    // Balls faced counts legal balls + no-balls (not wides)
    if (ball.extras !== 'wide') {
      batter.balls += 1;
    }
    if (ball.batterRuns === 4) {
      batter.fours += 1;
      fours += 1;
    } else if (ball.batterRuns === 6) {
      batter.sixes += 1;
      sixes += 1;
    }

    // Extras
    if (ball.extras === 'wide') {
      wides += 1;
      extrasTotal += ball.extraRuns || 1;
    } else if (ball.extras === 'no-ball') {
      noBalls += 1;
      extrasTotal += ball.extraRuns || 1;
    }

    // Bowler record
    if (!bowlerMap.has(ball.bowler)) {
      bowlerMap.set(ball.bowler, {
        name: ball.bowler,
        runsConceded: 0,
        legalBalls: 0,
        wickets: 0,
      });
    }
    const bowler = bowlerMap.get(ball.bowler);
    bowler.runsConceded += ball.runs;
    if (ball.isLegal) {
      bowler.legalBalls += 1;
    }

    // Wickets & partnership reset
    if (ball.isWicket) {
      batter.isOut = true;
      batter.wicketType = ball.wicketType || 'out';
      if (ball.wicketType !== 'run-out') {
        bowler.wickets += 1;
      }
      partnershipRuns = 0;
      partnershipBalls = 0;
    } else {
      partnershipRuns += ball.runs;
      if (ball.isLegal) {
        partnershipBalls += 1;
      }
    }

    // Over summary
    if (!overMap.has(ball.over)) {
      overMap.set(ball.over, {
        overNumber: ball.over + 1,
        overIndex: ball.over,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
      });
    }
    const ov = overMap.get(ball.over);
    ov.runs += ball.runs;
    if (ball.isWicket) ov.wickets += 1;
    if (ball.isLegal) ov.legalBalls += 1;
  }

  const batters = Array.from(batterMap.values()).map((b) => ({
    ...b,
    strikeRate: b.balls > 0 ? Number(((b.runs * 100) / b.balls).toFixed(1)) : 0,
  }));

  const bowlers = Array.from(bowlerMap.values()).map((bw) => ({
    name: bw.name,
    runsConceded: bw.runsConceded,
    legalBalls: bw.legalBalls,
    overs: formatOvers(bw.legalBalls),
    wickets: bw.wickets,
    economy: computeRunRate(bw.runsConceded, bw.legalBalls),
  }));

  const recentOvers = Array.from(overMap.values())
    .sort((a, b) => a.overIndex - b.overIndex)
    .slice(-4);

  return {
    batters,
    bowlers,
    extras: {
      total: extrasTotal,
      wides,
      noBalls,
    },
    boundaries: {
      fours,
      sixes,
      total: fours + sixes,
    },
    partnership: {
      runs: partnershipRuns,
      balls: partnershipBalls,
    },
    recentOvers,
  };
}

async function computeMatchFacts(match) {
  const [scoreboardSnapshot, balls] = await Promise.all([
    buildMatchScoreboard(match),
    Ball.find({
      matchId: match.matchId,
      cycle: match.currentCycle,
    })
      .sort({ seq: 1 })
      .lean(),
  ]);

  const inn1Balls = balls.filter((b) => b.innings === 1);
  const inn2Balls = balls.filter((b) => b.innings === 2);

  const inn1Details = computeInningsDetailedStats(inn1Balls, match.teams.teamA.name);
  const inn2Details =
    inn2Balls.length > 0 || match.currentInnings === 2
      ? computeInningsDetailedStats(inn2Balls, match.teams.teamB.name)
      : null;

  const allBatters = [
    ...inn1Details.batters.map((b) => ({ ...b, innings: 1 })),
    ...(inn2Details ? inn2Details.batters.map((b) => ({ ...b, innings: 2 })) : []),
  ];

  const allBowlers = [
    ...inn1Details.bowlers.map((bw) => ({ ...bw, innings: 1 })),
    ...(inn2Details ? inn2Details.bowlers.map((bw) => ({ ...bw, innings: 2 })) : []),
  ];

  const sortedBatters = [...allBatters].sort(
    (a, b) => b.runs - a.runs || a.balls - b.balls || b.fours - a.fours
  );
  const topScorer = sortedBatters[0] || null;

  const sortedBowlers = [...allBowlers]
    .filter((bw) => bw.wickets > 0)
    .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded);
  const topWicketTaker = sortedBowlers[0] || null;

  const activeDetails = match.currentInnings === 2 && inn2Details ? inn2Details : inn1Details;

  const totalExtras = {
    total: inn1Details.extras.total + (inn2Details ? inn2Details.extras.total : 0),
    wides: inn1Details.extras.wides + (inn2Details ? inn2Details.extras.wides : 0),
    noBalls: inn1Details.extras.noBalls + (inn2Details ? inn2Details.extras.noBalls : 0),
  };

  const totalBoundaries = {
    fours: inn1Details.boundaries.fours + (inn2Details ? inn2Details.boundaries.fours : 0),
    sixes: inn1Details.boundaries.sixes + (inn2Details ? inn2Details.boundaries.sixes : 0),
    total: inn1Details.boundaries.total + (inn2Details ? inn2Details.boundaries.total : 0),
  };

  return {
    matchId: scoreboardSnapshot.id,
    title: scoreboardSnapshot.title,
    format: scoreboardSnapshot.format,
    status: scoreboardSnapshot.status,
    currentCycle: scoreboardSnapshot.currentCycle,
    currentInnings: scoreboardSnapshot.currentInnings,
    totalBallsRecorded: balls.length,
    result: scoreboardSnapshot.result,
    currentScore: scoreboardSnapshot.scoreboard,
    topScorer,
    topWicketTaker,
    activePartnership: {
      runs: activeDetails.partnership.runs,
      balls: activeDetails.partnership.balls,
      batters: [scoreboardSnapshot.scoreboard.striker, scoreboardSnapshot.scoreboard.nonStriker],
    },
    extras: totalExtras,
    boundaries: totalBoundaries,
    recentOvers: activeDetails.recentOvers,
    batters: allBatters,
    bowlers: allBowlers,
  };
}

module.exports = {
  computeMatchFacts,
};
