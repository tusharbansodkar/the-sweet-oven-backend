const mongoose = require("mongoose");

const businessMembershipSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    businessId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },
    role: {
      type: String,
      required: true,
      enum: ["owner", "manager", "staff"],
    },
    status: {
      type: String,
      required: true,
      enum: ["active", "inactive"],
      default: "active",
    },
  },
  { timestamps: true },
);

businessMembershipSchema.index({ userId: 1, businessId: 1 }, { unique: true });

const BusinessMembership = mongoose.model(
  "BusinessMembership",
  businessMembershipSchema,
);

module.exports = BusinessMembership;
