const mongoose = require("mongoose");

const processedMessageSchema = new mongoose.Schema(
  {
    messageId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    businessId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },

    status: {
      type: String,
      enum: ["processing", "processed", "failed"],
      default: "processing",
    },

    receivedAt: {
      type: Date,
      default: Date.now,
    },

    processedAt: {
      type: Date,
      default: null,
    },

    attempts: {
      type: Number,
      default: 1,
      min: 1,
    },

    lastError: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: true,
  },
);

// Retrieve messages belonging to a business.
processedMessageSchema.index({
  businessId: 1,
  receivedAt: -1,
});

const ProcessedMessage = mongoose.model(
  "ProcessedMessage",
  processedMessageSchema,
);

module.exports = ProcessedMessage;
