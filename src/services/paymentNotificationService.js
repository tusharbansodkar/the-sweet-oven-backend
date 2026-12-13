const Business = require("../models/Business");
const Customer = require("../models/Customer");
const { sendInteractiveButtons } = require("./whatsappService");

async function sendPaymentMethodSelection(order) {
  const orderReference = order._id.toString().slice(-6).toUpperCase();

  const [business, customer] = await Promise.all([
    Business.findById(order.businessId).select("name paymentSettings"),
    Customer.findOne({
      _id: order.customerId,
      businessId: order.businessId,
    }).select("phoneNumber"),
  ]);

  if (!business || !customer) {
    throw new Error("Business or customer not found for payment notification.");
  }

  const buttons = [
    {
      id: `PAYMENT_UPI:${order._id}`,
      title: "Pay using UPI",
    },
  ];

  if (order.fulfilmentType === "pickup") {
    buttons.push({
      id: `PAYMENT_CASH:${order._id}`,
      title: "Cash on Pickup",
    });
  }

  const message =
    `Great news! 🎉\n` +
    `Your order *${orderReference}* at *${business.name}* has been accepted.\n\n` +
    `Order total: *₹${(order.totalPaise / 100).toFixed(2)}*\n\n` +
    "Please select your preferred payment method.";

  await sendInteractiveButtons(customer.phoneNumber, message, buttons);
}

module.exports = {
  sendPaymentMethodSelection,
};
