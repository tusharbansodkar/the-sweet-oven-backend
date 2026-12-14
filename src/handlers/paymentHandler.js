const Business = require("../models/Business");

const { createOrGetPayment } = require("../services/paymentService");

const { sendTextMessage } = require("../services/whatsappService");

const {
  generateRazorpayPaymentLink,
} = require("../services/paymentlinkService");

async function handlePaymentSelection({
  buttonId,
  sender,
  businessId,
  customerId,
}) {
  // Extract payment method and order ID.
  const [paymentAction, orderId] = buttonId.split(":");

  const paymentMethods = {
    PAYMENT_ONLINE: "online",
    PAYMENT_CASH: "cash",
  };

  const method = paymentMethods[paymentAction];

  if (!method || !orderId) {
    throw new Error("Invalid payment selection.");
  }

  // Create or retrieve the payment.
  const payment = await createOrGetPayment({
    orderId,
    businessId,
    customerId,
    method,
  });

  // Retrieve business payment settings for online payment instructions.
  if (method === "online") {
    const business = await Business.findOne({
      _id: businessId,
      isActive: true,
    }).select("name");

    if (!business) {
      throw new Error("Business not found.");
    }

    const payLink = await generateRazorpayPaymentLink(payment);

    const message =
      `Please pay *₹${(payment.amountPaise / 100).toFixed(2)}* ` +
      `to ${business.name} by clicking the payment link.\n\n` +
      `Link: ${payLink}\n\n` +
      "Your order will be processed once the payment is completed.\n\n" +
      "The payment link will expire in 20 minutes.";

    await sendTextMessage(sender, message);

    return payment;
  }

  // Cash payment instructions.
  await sendTextMessage(
    sender,
    `Your order payment of *₹${(payment.amountPaise / 100).toFixed(2)}* is set to Cash on Pickup.\n\nPlease pay at the ${business.name} when collecting your order.`,
  );

  return payment;
}

module.exports = {
  handlePaymentSelection,
};
