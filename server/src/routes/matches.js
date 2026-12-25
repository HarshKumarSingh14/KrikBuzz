const express = require('express');
const Match = require('../models/Match');
const Ball = require('../models/Ball');
const Prediction = require('../models/Prediction');
const { authenticate, requireRole } = require('../middleware/auth');
const { buildMatchScoreboard } = require('../services/scoreboard');
const {
  VALID_BUCKETS,
  checkOverPredictionLock,
  getMatchLeaderboard,
} = require('../services/predictions');
const {
  generateNextBall,
  startSimulation,
  stopSimulation,
  isSimulationRunning,
} = require('../services/simulator');

const router = express.Router();

router.get('/', async (_req, res, next) => {
  try {
    const matches = await Match.find().sort({ createdAt: 1 });
    const formatted = await Promise.all(matches.map((match) => buildMatchScoreboard(match)));
    return res.json({ matches: formatted });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/balls', async (req, res, next) => {
  try {
    const { id } = req.params;
    const match = await Match.findOne({ matchId: id }).select('matchId').lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    let sinceSeq = 0;
    if (req.query.since !== undefined && req.query.since !== '') {
      const parsed = Number(req.query.since);
      if (!Number.isInteger(parsed) || parsed < 0) {
        return res
          .status(400)
          .json({ error: 'Invalid "since" query parameter; must be a non-negative integer' });
      }
      sinceSeq = parsed;
    }

    const balls = await Ball.find({
      matchId: id,
      seq: { $gt: sinceSeq },
    }).sort({ seq: 1 });

    return res.json({
      balls: balls.map((ball) => ball.toDTO()),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/simulate', authenticate, requireRole('admin'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const match = await Match.findOne({ matchId: id });
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const action = req.body && req.body.action ? String(req.body.action).toLowerCase() : 'step';

    if (action === 'step') {
      const result = await generateNextBall(id);
      return res.json({
        action: 'step',
        running: isSimulationRunning(id),
        ball: result.ball,
        match: result.matchSnapshot,
      });
    }

    if (action === 'start') {
      const started = startSimulation(id);
      return res.json({
        action: 'start',
        started,
        running: isSimulationRunning(id),
        matchId: id,
      });
    }

    if (action === 'stop') {
      const stopped = stopSimulation(id);
      return res.json({
        action: 'stop',
        stopped,
        running: isSimulationRunning(id),
        matchId: id,
      });
    }

    if (action === 'status') {
      return res.json({
        action: 'status',
        running: isSimulationRunning(id),
        matchId: id,
      });
    }

    return res.status(400).json({
      error: 'Invalid simulation action. Allowed actions: step, start, stop, status',
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/predictions', authenticate, async (req, res, next) => {
  try {
    const { id } = req.params;
    const match = await Match.findOne({ matchId: id });
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const { innings, over, bucket } = req.body || {};

    if (!Number.isInteger(innings) || (innings !== 1 && innings !== 2)) {
      return res.status(400).json({ error: 'innings must be integer 1 or 2' });
    }
    if (!Number.isInteger(over) || over < 0 || over >= match.maxOvers) {
      return res
        .status(400)
        .json({ error: `over must be an integer between 0 and ${match.maxOvers - 1}` });
    }
    if (typeof bucket !== 'string' || !VALID_BUCKETS.includes(bucket)) {
      return res.status(400).json({
        error: `bucket must be one of: ${VALID_BUCKETS.join(', ')}`,
      });
    }

    const lockCheck = await checkOverPredictionLock(match, innings, over);
    if (lockCheck.locked) {
      return res.status(409).json({ error: lockCheck.reason });
    }

    const prediction = await Prediction.create({
      matchId: id,
      cycle: match.currentCycle,
      userId: req.user.id,
      userName: req.user.name,
      innings,
      over,
      bucket,
    });

    return res.status(201).json({
      prediction: prediction.toDTO(),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res
        .status(409)
        .json({ error: 'You have already submitted a prediction for this innings and over' });
    }
    return next(err);
  }
});

router.get('/:id/predictions', authenticate, async (req, res, next) => {
  try {
    const { id } = req.params;
    const match = await Match.findOne({ matchId: id }).select('matchId currentCycle').lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const predictions = await Prediction.find({
      matchId: id,
      cycle: match.currentCycle,
      userId: req.user.id,
    }).sort({ innings: 1, over: 1 });

    return res.json({
      matchId: id,
      cycle: match.currentCycle,
      predictions: predictions.map((p) => p.toDTO()),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/leaderboard', async (req, res, next) => {
  try {
    const { id } = req.params;
    const match = await Match.findOne({ matchId: id }).select('matchId currentCycle').lean();
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const leaderboard = await getMatchLeaderboard(id, match.currentCycle);
    return res.json({
      matchId: id,
      cycle: match.currentCycle,
      leaderboard,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
