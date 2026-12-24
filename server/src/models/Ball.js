const mongoose = require('mongoose');

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      index: true,
    },
    cycle: {
      type: Number,
      required: true,
      default: 1,
    },
    seq: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isInteger,
        message: 'seq must be an integer',
      },
    },
    innings: {
      type: Number,
      required: true,
      enum: [1, 2],
    },
    over: {
      type: Number,
      required: true,
      min: 0,
    },
    ballInOver: {
      type: Number,
      default: null,
      min: 1,
      max: 6,
    },
    batsman: {
      type: String,
      required: true,
    },
    nonStriker: {
      type: String,
      default: null,
    },
    bowler: {
      type: String,
      required: true,
    },
    runs: {
      type: Number,
      required: true,
      min: 0,
    },
    batterRuns: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    extraRuns: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    extras: {
      type: String,
      enum: ['wide', 'no-ball', null],
      default: null,
    },
    isLegal: {
      type: Boolean,
      required: true,
    },
    isWicket: {
      type: Boolean,
      required: true,
      default: false,
    },
    wicketType: {
      type: String,
      enum: ['bowled', 'caught', 'lbw', 'run-out', 'stumped', null],
      default: null,
    },
    dismissedPlayer: {
      type: String,
      default: null,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
    },
    commentary: {
      type: String,
      default: null,
    },
  },
  {
    versionKey: false,
  }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, seq: 1 });

ballSchema.methods.toDTO = function toDTO() {
  return {
    id: this._id.toString(),
    matchId: this.matchId,
    cycle: this.cycle,
    seq: this.seq,
    innings: this.innings,
    over: this.over,
    ballInOver: this.ballInOver,
    batsman: this.batsman,
    nonStriker: this.nonStriker,
    bowler: this.bowler,
    runs: this.runs,
    batterRuns: this.batterRuns,
    extraRuns: this.extraRuns,
    extras: this.extras,
    isLegal: this.isLegal,
    isWicket: this.isWicket,
    wicketType: this.wicketType,
    dismissedPlayer: this.dismissedPlayer,
    timestamp: this.timestamp,
    commentary: this.commentary,
  };
};

module.exports = mongoose.model('Ball', ballSchema);
