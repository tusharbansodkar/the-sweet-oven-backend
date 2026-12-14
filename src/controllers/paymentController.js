const Razorpay = require("razorpay");
const {
  validatePaymentVerification,
} = require("razorpay/dist/utils/razorpay-utils");

const fs = require("fs/promises");
const path = require("path");

const Payment = require("../models/Payment");
const Business = require("../models/Business");

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}

function getWhatsAppNumber(phoneNumber) {
  const digits = String(phoneNumber || "").replace(/\D/g, "");

  // Business numbers in this project are Indian.
  return digits.length === 10 ? `91${digits}` : digits;
}

async function renderPaymentPage(res, pageName, data = {}) {
  const filePath = path.join(__dirname, "../views/payment", pageName);

  let html = await fs.readFile(filePath, "utf8");

  for (const [key, value] of Object.entries(data)) {
    html = html.replaceAll(`{{${key}}}`, escapeHtml(value));
  }

  return res.status(200).type("html").send(html);
}

async function razorpayCallback(req, res) {
  try {
    const {
      razorpay_payment_id: paymentId,
      razorpay_payment_link_id: paymentLinkId,
      razorpay_payment_link_reference_id: referenceId,
      razorpay_payment_link_status: linkStatus,
      razorpay_signature: signature,
    } = req.query;

    if (
      !paymentId ||
      !paymentLinkId ||
      !referenceId ||
      !linkStatus ||
      !signature
    ) {
      return renderPaymentPage(res, "pending.html");
    }

    const payment = await Payment.findOne({
      razorpayPaymentLinkId: paymentLinkId,
      method: "online",
    });

    if (!payment) {
      return renderPaymentPage(res, "pending.html");
    }

    // The reference ID was set to the Payment document's ID
    // when the Razorpay Payment Link was created.
    if (referenceId !== payment._id.toString()) {
      return renderPaymentPage(res, "failed.html");
    }

    // Verify the callback signature using Razorpay's SDK utility.
    try {
      validatePaymentVerification(
        {
          payment_link_id: paymentLinkId,
          payment_id: paymentId,
          payment_link_reference_id: referenceId,
          payment_link_status: linkStatus,
        },
        signature,
        process.env.RAZORPAY_KEY_SECRET,
      );
    } catch (error) {
      console.error("Razorpay signature verification failed.");
      return renderPaymentPage(res, "failed.html");
    }

    // A valid signature alone is not enough. Confirm the current
    // status and payment amount directly with Razorpay.
    const [razorpayLink, razorpayPayment] = await Promise.all([
      razorpay.paymentLink.fetch(paymentLinkId),
      razorpay.payments.fetch(paymentId),
    ]);

    const isPaymentValid =
      linkStatus === "paid" &&
      razorpayLink.status === "paid" &&
      razorpayLink.id === paymentLinkId &&
      razorpayLink.reference_id === referenceId &&
      razorpayLink.amount === payment.amountPaise &&
      razorpayLink.amount_paid === payment.amountPaise &&
      razorpayLink.currency === payment.currency &&
      razorpayPayment.id === paymentId &&
      razorpayPayment.status === "captured" &&
      razorpayPayment.amount === payment.amountPaise &&
      razorpayPayment.currency === payment.currency;

    if (!isPaymentValid) {
      return renderPaymentPage(res, "pending.html");
    }

    // Idempotent update: repeated callbacks won't overwrite
    // an already completed payment.
    const updatedPayment = await Payment.findOneAndUpdate(
      {
        _id: payment._id,
        businessId: payment.businessId,
        razorpayPaymentLinkId: paymentLinkId,
        status: { $ne: "completed" },
      },
      {
        $set: {
          status: "completed",
          razorpayPaymentId: paymentId,
          razorpayPaymentLinkStatus: razorpayLink.status,
          verifiedAt: new Date(),
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );

    // If it was already completed, load the current record.
    const confirmedPayment =
      updatedPayment ||
      (await Payment.findOne({
        _id: payment._id,
        businessId: payment.businessId,
        status: "completed",
        razorpayPaymentId: paymentId,
      }));

    if (!confirmedPayment) {
      return renderPaymentPage(res, "pending.html");
    }

    const business = await Business.findOne({
      _id: confirmedPayment.businessId,
      isActive: true,
    }).select("name whatsappPhoneNumber");

    if (!business) {
      return renderPaymentPage(res, "pending.html");
    }

    return renderPaymentPage(res, "success.html", {
      BUSINESS_NAME: business.name,
      AMOUNT: (confirmedPayment.amountPaise / 100).toFixed(2),
      WHATSAPP_URL: `https://wa.me/${getWhatsAppNumber(
        business.whatsappPhoneNumber,
      )}`,
    });
  } catch (error) {
    console.error("Razorpay callback error:", error.message);

    return renderPaymentPage(res, "pending.html");
  }
}

module.exports = {
  razorpayCallback,
};
