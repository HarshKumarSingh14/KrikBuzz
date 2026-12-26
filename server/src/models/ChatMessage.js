const mongoose = require('mongoose');

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      index: true,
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
    userRole: {
      type: String,
      enum: ['fan', 'admin'],
      default: 'fan',
    },
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

chatMessageSchema.index({ matchId: 1, timestamp: -1 });

chatMessageSchema.methods.toDTO = function toDTO() {
  return {
    id: this._id.toString(),
    matchId: this.matchId,
    userId: this.userId.toString(),
    userName: this.userName,
    userRole: this.userRole,
    text: this.text,
    timestamp: this.timestamp,
  };
};

module.exports = mongoose.model('ChatMessage', chatMessageSchema);
