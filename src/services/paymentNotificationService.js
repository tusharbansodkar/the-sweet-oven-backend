const Business = require("../models/Business");
const Customer = require("../models/Customer");
const Order = require("../models/Order");
const Payment = require("../models/Payment");
const {
  sendInteractiveButtons,
  sendTextMessage,
} = require("./whatsappService");

function getWhatsAppNumber(phoneNumber) {
  const digits = String(phoneNumber || "").replace(/\D/g, "");

  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;

  throw new Error("Invalid customer WhatsApp number.");
}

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
      id: `PAYMENT_ONLINE:${order._id}`,
      title: "Pay Now",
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

async function sendPaymentSuccessNotification(paymentId) {
  // Atomically claim the notification so callback and webhook
  // cannot send it simultaneously.
  const payment = await Payment.findOneAndUpdate(
    {
      _id: paymentId,
      status: "completed",
      successNotificationStatus: { $in: ["pending", "not_applicable"] },
    },
    {
      $set: { successNotificationStatus: "sending" },
    },
    { new: true },
  );

  // Already sent, currently being sent, or not eligible.
  if (!payment) return;

  try {
    const [customer, order, business] = await Promise.all([
      Customer.findOne({
        _id: payment.customerId,
        businessId: payment.businessId,
      }),
      Order.findOne({
        _id: payment.orderId,
        businessId: payment.businessId,
      }),
      Business.findOne({
        _id: payment.businessId,
        isActive: true,
      }),
    ]);

    if (!customer || !order || !business) {
      throw new Error("Payment notification details could not be found.");
    }

    const recipient = getWhatsAppNumber(customer.phoneNumber);
    const customerName = customer.name?.trim() || "Customer";
    const orderReference = order._id.toString().slice(-6).toUpperCase();
    const amount = (payment.amountPaise / 100).toFixed(2);

    const message =
      `Hi ${customerName}! 🎉\n\n` +
      `Your payment of *₹${amount}* for order *${orderReference}* ` +
      `has been received successfully.\n\n` +
      `Thank you for ordering from ${business.name}! ❤️`;

    await sendTextMessage(recipient, message);

    await Payment.updateOne(
      {
        _id: payment._id,
        businessId: payment.businessId,
        successNotificationStatus: "sending",
      },
      {
        $set: {
          successNotificationStatus: "sent",
          successNotificationSentAt: new Date(),
        },
      },
    );

    console.log("Payment success notification accepted by WhatsApp API.", {
      paymentId: payment._id.toString(),
    });
  } catch (error) {
    await Payment.updateOne(
      {
        _id: payment._id,
        businessId: payment.businessId,
        successNotificationStatus: "sending",
      },
      {
        $set: { successNotificationStatus: "failed" },
      },
    );

    console.error("Payment success notification failed:", error.message);
  }
}

async function sendPaymentFailureNotification(paymentId) {
  const payment = await Payment.findOneAndUpdate(
    {
      _id: paymentId,
      status: "failed",
      failureNotificationStatus: {
        $in: ["pending", "not_applicable"],
      },
    },
    {
      $set: { failureNotificationStatus: "sending" },
    },
    { new: true },
  );

  if (!payment) return;

  try {
    const [customer, order, business] = await Promise.all([
      Customer.findOne({
        _id: payment.customerId,
        businessId: payment.businessId,
      }),
      Order.findOne({
        _id: payment.orderId,
        businessId: payment.businessId,
      }),
      Business.findOne({
        _id: payment.businessId,
        isActive: true,
      }),
    ]);

    if (!customer || !order || !business) {
      throw new Error("Payment notification details could not be found.");
    }

    const recipient = getWhatsAppNumber(customer.phoneNumber);
    const customerName = customer.name?.trim() || "Customer";
    const orderReference = order._id.toString().slice(-6).toUpperCase();

    const message =
      `Hi ${customerName}! 👋\n\n` +
      `Your payment link for order *${orderReference}* ` +
      `at *${business.name}* has expired or been cancelled.\n\n` +
      `Don't worry! Your order has not been automatically cancelled. ` +
      `Please contact us if you'd still like to complete your payment. ❤️`;

    await sendTextMessage(recipient, message);

    await Payment.updateOne(
      {
        _id: payment._id,
        businessId: payment.businessId,
        failureNotificationStatus: "sending",
      },
      {
        $set: {
          failureNotificationStatus: "sent",
          failureNotificationSentAt: new Date(),
        },
      },
    );

    console.log("Payment failure notification accepted by WhatsApp API.", {
      paymentId: payment._id.toString(),
    });
  } catch (error) {
    await Payment.updateOne(
      {
        _id: payment._id,
        businessId: payment.businessId,
        failureNotificationStatus: "sending",
      },
      {
        $set: { failureNotificationStatus: "failed" },
      },
    );

    console.error("Payment failure notification failed:", error.message);
  }
}

module.exports = {
  sendPaymentMethodSelection,
  sendPaymentSuccessNotification,
  sendPaymentFailureNotification,
};
