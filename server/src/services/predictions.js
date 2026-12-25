const mongoose = require('mongoose');
const Prediction = require('../models/Prediction');
const Ball = require('../models/Ball');

const { VALID_BUCKETS } = Prediction;

function getBucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

function computePredictionPoints(predictedBucket, actualBucket) {
  const predIdx = VALID_BUCKETS.indexOf(predictedBucket);
  const actualIdx = VALID_BUCKETS.indexOf(actualBucket);
  if (predIdx === -1 || actualIdx === -1) return 0;

  const diff = Math.abs(predIdx - actualIdx);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

async function checkOverPredictionLock(match, innings, over) {
  if (match.status === 'completed') {
    return { locked: true, reason: 'Match has ended; predictions are locked' };
  }
  if (innings < match.currentInnings) {
    return { locked: true, reason: 'Innings has already finished; predictions are locked' };
  }
  if (over < 0 || over >= match.maxOvers) {
    return { locked: true, reason: `Over must be between 0 and ${match.maxOvers - 1}` };
  }

  if (innings === match.currentInnings) {
    const [existingInOver, legalBallsCount] = await Promise.all([
      Ball.exists({
        matchId: match.matchId,
        cycle: match.currentCycle,
        innings,
        over,
      }),
      Ball.countDocuments({
        matchId: match.matchId,
        cycle: match.currentCycle,
        innings,
        isLegal: true,
      }),
    ]);

    const currentOverIndex = Math.floor(legalBallsCount / 6);
    if (existingInOver || over < currentOverIndex) {
      return {
        locked: true,
        reason: `Predictions for innings ${innings}, over ${over} are locked because that over has already started`,
      };
    }
  }

  return { locked: false, reason: null };
}

async function scoreCompletedOver(matchId, cycle, innings, over) {
  const overBalls = await Ball.find({
    matchId,
    cycle,
    innings,
    over,
  })
    .select('runs')
    .lean();

  const actualRuns = overBalls.reduce((sum, b) => sum + b.runs, 0);
  const actualBucket = getBucketForRuns(actualRuns);

  const pendingPredictions = await Prediction.find({
    matchId,
    cycle,
    innings,
    over,
    status: 'pending',
  });

  if (pendingPredictions.length > 0) {
    const scoredAt = new Date();
    const bulkOps = pendingPredictions.map((pred) => ({
      updateOne: {
        filter: { _id: pred._id, status: 'pending' },
        update: {
          $set: {
            status: 'scored',
            actualRuns,
            actualBucket,
            points: computePredictionPoints(pred.bucket, actualBucket),
            scoredAt,
          },
        },
      },
    }));
    await Prediction.bulkWrite(bulkOps);
  }

  return {
    scoredCount: pendingPredictions.length,
    actualRuns,
    actualBucket,
  };
}

async function getMatchLeaderboard(matchId, cycle) {
  const rows = await Prediction.aggregate([
    {
      $match: {
        matchId,
        cycle,
      },
    },
    {
      $group: {
        _id: '$userId',
        name: { $last: '$userName' },
        points: { $sum: '$points' },
        predictionsCount: { $sum: 1 },
        scoredCount: {
          $sum: { $cond: [{ $eq: ['$status', 'scored'] }, 1, 0] },
        },
        exactHits: {
          $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] },
        },
        adjacentHits: {
          $sum: { $cond: [{ $eq: ['$points', 3] }, 1, 0] },
        },
      },
    },
    {
      $sort: {
        points: -1,
        exactHits: -1,
        adjacentHits: -1,
        scoredCount: -1,
        name: 1,
      },
    },
  ]);

  return rows.map((row, index) => ({
    rank: index + 1,
    userId: row._id instanceof mongoose.Types.ObjectId ? row._id.toString() : String(row._id),
    name: row.name,
    points: row.points,
    predictionsCount: row.predictionsCount,
    scoredCount: row.scoredCount,
    exactHits: row.exactHits,
    adjacentHits: row.adjacentHits,
  }));
}

module.exports = {
  VALID_BUCKETS,
  getBucketForRuns,
  computePredictionPoints,
  checkOverPredictionLock,
  scoreCompletedOver,
  getMatchLeaderboard,
};
