const mongoose = require('mongoose');

const VALID_BUCKETS = ['0-5', '6-10', '11+'];

const predictionSchema = new mongoose.Schema(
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
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    userName: {
      type: String,
      required: true,
      trim: true,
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
      validate: {
        validator: Number.isInteger,
        message: 'over must be an integer',
      },
    },
    bucket: {
      type: String,
      required: true,
      enum: VALID_BUCKETS,
    },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'scored'],
      default: 'pending',
    },
    actualRuns: {
      type: Number,
      default: null,
    },
    actualBucket: {
      type: String,
      enum: [...VALID_BUCKETS, null],
      default: null,
    },
    points: {
      type: Number,
      required: true,
      default: 0,
    },
    scoredAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Enforce strictly one prediction per fan per innings+over (scoped per match cycle)
predictionSchema.index(
  { matchId: 1, cycle: 1, userId: 1, innings: 1, over: 1 },
  { unique: true }
);
predictionSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1, status: 1 });

predictionSchema.methods.toDTO = function toDTO() {
  return {
    id: this._id.toString(),
    matchId: this.matchId,
    cycle: this.cycle,
    userId: this.userId.toString(),
    userName: this.userName,
    innings: this.innings,
    over: this.over,
    bucket: this.bucket,
    status: this.status,
    actualRuns: this.actualRuns,
    actualBucket: this.actualBucket,
    points: this.points,
    scoredAt: this.scoredAt,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('Prediction', predictionSchema);
module.exports.VALID_BUCKETS = VALID_BUCKETS;
