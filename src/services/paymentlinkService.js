const Razorpay = require("razorpay");

const Customer = require("../models/Customer");

const Payment = require("../models/Payment");

async function generateRazorpayPaymentLink(payment) {
  const customer = await Customer.findById(payment.customerId);

  const orderReferenceId = payment._id.toString();

  if (!customer) {
    throw new Error("Customer not found.");
  }

  if (!payment || payment.status !== "pending") {
    throw new Error("Invalid payment or payment is not pending.");
  }

  try {
    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });

    const paymentLink = await razorpay.paymentLink.create({
      amount: payment.amountPaise,
      currency: payment.currency,
      description: "Payment for order",
      accept_partial: false,
      reference_id: orderReferenceId,
      expire_by: Math.floor(Date.now() / 1000) + 20 * 60, // Expires in 20 minutes
      customer: {
        name: customer._id.toString(),
        phone: "+91" + customer.phoneNumber,
      },
      notify: {
        sms: true,
        email: false,
      },
      reminder_enable: true,
      callback_url: `${process.env.BASE_URL}/api/payments/razorpay/callback`,
      callback_method: "get",
    });

    const updatedPayment = await Payment.updateOne(
      { _id: payment._id, businessId: payment.businessId },
      {
        $set: {
          razorpayPaymentLinkId: paymentLink.id,
          razorpayPaymentLinkStatus: paymentLink.status,
        },
      },
    );

    if (updatedPayment.matchedCount !== 1) {
      throw new Error("Could not associate payment link with payment.");
    }

    console.log("Razorpay payment link created:", paymentLink);

    return paymentLink.short_url;
  } catch (err) {
    console.error("Error initializing Razorpay:", err);
    throw new Error("Failed to initialize Razorpay.");
  }
}

module.exports = {
  generateRazorpayPaymentLink,
};
