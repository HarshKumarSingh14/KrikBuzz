const mongoose = require('mongoose');

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    shortName: { type: String, required: true },
    players: { type: [String], required: true },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    title: { type: String, required: true },
    format: { type: String, default: 'T20' },
    maxOvers: { type: Number, default: 20, min: 1 },
    maxWickets: { type: Number, default: 10, min: 1, max: 10 },
    status: {
      type: String,
      enum: ['scheduled', 'live', 'completed'],
      default: 'live',
    },
    currentCycle: { type: Number, default: 1, min: 1 },
    currentInnings: { type: Number, enum: [1, 2], default: 1 },
    lastSeq: { type: Number, default: 0, min: 0 },
    teams: {
      teamA: { type: teamSchema, required: true },
      teamB: { type: teamSchema, required: true },
    },
    state: {
      battingTeamIndex: { type: Number, enum: [0, 1], default: 0 },
      strikerIndex: { type: Number, default: 0 },
      nonStrikerIndex: { type: Number, default: 1 },
      nextBatterIndex: { type: Number, default: 2 },
      bowlerIndex: { type: Number, default: 9 },
      lastBowlerIndex: { type: Number, default: null },
      target: { type: Number, default: null },
      result: { type: String, default: null },
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Match', matchSchema);
