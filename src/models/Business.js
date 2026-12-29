const mongoose = require("mongoose");

const businessSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    whatsappPhoneNumber: {
      type: String,
      required: true,
      trim: true,
    },

    whatsappPhoneNumberId: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },

    currency: {
      type: String,
      default: "INR",
      uppercase: true,
    },

    address: {
      street: String,
      city: String,
      state: String,
      postalCode: String,
      country: {
        type: String,
        default: "India",
      },
    },

    paymentSettings: {
      upiId: {
        type: String,
        default: null,
      },
      upiQrImageUrl: {
        type: String,
        default: null,
      },
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

const Business = mongoose.model("Business", businessSchema);

module.exports = Business;
