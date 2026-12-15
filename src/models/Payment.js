const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    businessId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },

    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
    },

    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
    },

    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Payment amount must be a valid integer in paise.",
      },
    },

    currency: {
      type: String,
      default: "INR",
      uppercase: true,
      trim: true,
    },

    method: {
      type: String,
      enum: ["upi", "cash", "online"],
      required: true,
    },

    status: {
      type: String,
      enum: [
        "pending",
        "verification_pending",
        "completed",
        "failed",
        "refunded",
      ],
      default: "pending",
    },

    razorpayPaymentLinkId: {
      type: String,
      trim: true,
      default: "",
    },

    razorpayPaymentId: {
      type: String,
      trim: true,
      default: "",
    },

    razorpayPaymentLinkStatus: {
      type: String,
      trim: true,
      default: "",
    },

    verifiedAt: {
      type: Date,
      default: null,
    },

    notes: {
      type: String,
      trim: true,
      default: "",
    },

    successNotificationStatus: {
      type: String,
      enum: ["not_applicable", "pending", "sending", "sent", "failed"],
      default: "not_applicable",
    },

    failureNotificationStatus: {
      type: String,
      enum: ["not_applicable", "pending", "sending", "sent", "failed"],
      default: "not_applicable",
    },

    successNotificationSentAt: {
      type: Date,
      default: null,
    },

    failureNotificationSentAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

// Retrieve payment history for an order.
paymentSchema.index({
  businessId: 1,
  orderId: 1,
});

const Payment = mongoose.model("Payment", paymentSchema);

module.exports = Payment;
