const mongoose = require("mongoose");

const webhookEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    eventType: {
      type: String,
      required: true,
      trim: true,
    },

    status: {
      type: String,
      enum: ["processing", "processed", "failed"],
      default: "processing",
    },

    processedAt: {
      type: Date,
      default: null,
    },

    error: {
      type: String,
      default: "",
      trim: true,
    },
  },
  { timestamps: true },
);

webhookEventSchema.index({ status: 1, createdAt: 1 });

const WebhookEvent = mongoose.model("WebhookEvent", webhookEventSchema);

module.exports = WebhookEvent;
