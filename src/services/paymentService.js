const Order = require("../models/Order");
const Payment = require("../models/Payment");

const ACTIVE_PAYMENT_STATUSES = ["pending", "verification_pending"];

async function createOrGetPayment({ orderId, businessId, customerId, method }) {
  // Validate the payment method.
  if (!["online", "cash"].includes(method)) {
    throw new Error("Invalid payment method.");
  }

  // Find the order and verify ownership.
  const order = await Order.findOne({
    _id: orderId,
    businessId,
    customerId,
  });

  if (!order) {
    throw new Error("Order not found.");
  }

  // Only accepted orders can proceed to payment.
  if (order.status !== "accepted") {
    throw new Error("Payment can only be initiated for accepted orders.");
  }

  // Cash is currently available only for pickup orders.
  if (method === "cash" && order.fulfilmentType !== "pickup") {
    throw new Error("Cash payment is only available for pickup orders.");
  }

  // Check for an existing active payment.
  const existingPayment = await Payment.findOne({
    businessId,
    orderId: order._id,
    status: { $in: ACTIVE_PAYMENT_STATUSES },
  });

  if (existingPayment) {
    if (existingPayment.method !== method) {
      throw new Error(
        `An active ${existingPayment.method.toUpperCase()} payment already exists for this order.`,
      );
    }

    return existingPayment;
  }

  // Create payment using the persisted order total.
  const payment = await Payment.create({
    businessId,
    orderId: order._id,
    customerId: order.customerId,
    amountPaise: order.totalPaise,
    currency: order.currency,
    method,
    status: "pending",
  });

  return payment;
}

async function submitUpiUtr({ businessId, customerId, utr }) {
  // Validate the UTR format.
  if (!/^\d{12}$/.test(utr)) {
    throw new Error("Please provide a valid 12-digit UTR.");
  }

  // Check whether this customer has already submitted this UTR.
  const previouslySubmitted = await Payment.findOne({
    businessId,
    customerId,
    method: "upi",
    upiTransactionId: utr,
    status: "verification_pending",
  });

  if (previouslySubmitted) {
    return {
      payment: previouslySubmitted,
      alreadySubmitted: true,
    };
  }

  // Find outstanding UPI payments for this customer.
  const activePayments = await Payment.find({
    businessId,
    customerId,
    method: "upi",
    status: { $in: ["pending", "verification_pending"] },
  });

  if (activePayments.length === 0) {
    throw new Error("No outstanding UPI payment was found.");
  }

  if (activePayments.length > 1) {
    throw new Error(
      "You have multiple outstanding UPI payments. Please contact the bakery to identify the correct order.",
    );
  }

  const payment = activePayments[0];

  // Don't allow a different UTR to replace an already submitted one.
  if (payment.status === "verification_pending") {
    throw new Error(
      "Your UTR has already been submitted and is awaiting verification.",
    );
  }

  // Prevent reuse of another payment's UTR within this business.
  const duplicateUtr = await Payment.findOne({
    businessId,
    upiTransactionId: utr,
    _id: { $ne: payment._id },
  });

  if (duplicateUtr) {
    throw new Error(
      "This UTR has already been used. Please check your transaction reference.",
    );
  }

  // Update only if the payment is still pending.
  const updatedPayment = await Payment.findOneAndUpdate(
    {
      _id: payment._id,
      businessId,
      customerId,
      method: "upi",
      status: "pending",
      upiTransactionId: "",
    },
    {
      $set: {
        upiTransactionId: utr,
        status: "verification_pending",
      },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!updatedPayment) {
    throw new Error(
      "Your payment was updated by another request. Please try again.",
    );
  }

  return {
    payment: updatedPayment,
    alreadySubmitted: false,
  };
}

module.exports = {
  createOrGetPayment,
  submitUpiUtr,
};
