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

module.exports = {
  createOrGetPayment,
};
