const express = require('express');
const Match = require('../models/Match');
const Ball = require('../models/Ball');
const { authenticate, requireRole } = require('../middleware/auth');
const { buildMatchScoreboard } = require('../services/scoreboard');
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
      const scoreboard = await buildMatchScoreboard(result.match);
      return res.json({
        action: 'step',
        running: isSimulationRunning(id),
        ball: result.ball,
        match: scoreboard,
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

module.exports = router;
