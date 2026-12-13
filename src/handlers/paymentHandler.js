const Order = require("../models/Order");
const Business = require("../models/Business");

const { submitUpiUtr } = require("../services/paymentService");

const { createOrGetPayment } = require("../services/paymentService");

const { sendTextMessage } = require("../services/whatsappService");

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
    }).select("name paymentSettings");

    if (!business) {
      throw new Error("Business not found.");
    }

    const upiId = business.paymentSettings?.upiId;

    if (!upiId) {
      await sendTextMessage(
        sender,
        "UPI payment is currently unavailable. Please contact the bakery.",
      );
      return payment;
    }

    const message =
      `Please pay ₹${(payment.amountPaise / 100).toFixed(2)} ` +
      `to ${business.name} using UPI.\n\n` +
      `UPI ID: ${upiId}\n\n` +
      "After completing your payment, please share the UTR (transaction reference number) here.\n\n" +
      "Your payment will be marked as pending verification until the bakery confirms receipt.";

    await sendTextMessage(sender, message);

    return payment;
  }

  // Cash payment instructions.
  await sendTextMessage(
    sender,
    `Your order payment of ₹${(payment.amountPaise / 100).toFixed(2)} is set to Cash on Pickup.\n\nPlease pay at the bakery when collecting your order.`,
  );

  return payment;
}

async function handleUtrSubmission({
  message,
  sender,
  businessId,
  customerId,
  sendTextMessage,
}) {
  const utr = message.text?.body?.trim();

  // Let ordinary messages continue to the text handler.
  if (!/^\d{12}$/.test(utr || "")) {
    return false;
  }

  try {
    const result = await submitUpiUtr({
      businessId,
      customerId,
      utr,
    });

    if (result.alreadySubmitted) {
      await sendTextMessage(
        sender,
        "We've already received this UTR. Your payment is awaiting verification by our team. ❤️",
      );

      return true;
    }

    await sendTextMessage(
      sender,
      "Thank you! ❤️ We've received your UTR successfully.\n\n" +
        "Your payment is now awaiting verification by our team. " +
        "We'll update you once it's verified.",
    );

    return true;
  } catch (error) {
    await sendTextMessage(
      sender,
      `${error.message}\n\nPlease check your transaction reference or contact our team for assistance.`,
    );

    return true;
  }
}

module.exports = {
  handlePaymentSelection,
  handleUtrSubmission,
};
