const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema(
  {
    businessId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },

    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
    },

    currentState: {
      type: String,
      default: "IDLE",
      trim: true,
    },

    context: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },

    status: {
      type: String,
      enum: ["active", "closed"],
      default: "active",
    },

    lastMessageAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

// One conversation record per customer per business.
conversationSchema.index({ businessId: 1, customerId: 1 }, { unique: true });

const Conversation = mongoose.model("Conversation", conversationSchema);

module.exports = Conversation;
