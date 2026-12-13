const { sendPaymentMethodSelection } = require("./paymentNotificationService");
const Order = require("../models/Order");

const allowedTransitions = {
  pending_confirmation: ["accepted", "rejected", "cancelled"],
  accepted: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["completed", "cancelled"],
  out_for_delivery: ["completed", "cancelled"],
  completed: [],
  rejected: [],
  cancelled: [],
};

async function updateOrderStatus({ orderId, businessId, newStatus }) {
  const order = await Order.findOne({
    _id: orderId,
    businessId,
  });

  if (!order) {
    throw new Error("Order not found.");
  }

  const currentStatus = order.status;
  const permittedStatuses = allowedTransitions[currentStatus];

  if (!permittedStatuses?.includes(newStatus)) {
    throw new Error(
      `Cannot change order status from ${currentStatus} to ${newStatus}.`,
    );
  }

  // Update only if the status hasn't changed since we read it.
  const updatedOrder = await Order.findOneAndUpdate(
    {
      _id: orderId,
      businessId,
      status: currentStatus,
    },
    {
      $set: {
        status: newStatus,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!updatedOrder) {
    throw new Error(
      "Order status was changed by another request. Please refresh and try again.",
    );
  }

  if (updatedOrder.status === "accepted") {
    try {
      await sendPaymentMethodSelection(updatedOrder);
    } catch (error) {
      console.error("Payment method notification failed:", error.message);
    }
  }

  return updatedOrder;
}

module.exports = {
  updateOrderStatus,
};
