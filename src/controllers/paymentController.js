const Razorpay = require("razorpay");
const {
  validatePaymentVerification,
  validateWebhookSignature,
} = require("razorpay/dist/utils/razorpay-utils");

const {
  sendPaymentSuccessNotification,
  sendPaymentFailureNotification,
} = require("../services/paymentNotificationService");

const fs = require("fs/promises");
const path = require("path");

const Payment = require("../models/Payment");
const Business = require("../models/Business");

const WebhookEvent = require("../models/webhookEvent");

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

async function finishWebhookEvent(webhookEvent, status, error = "") {
  if (!webhookEvent) return;

  const isProcessed = status === "processed";

  await WebhookEvent.updateOne(
    { _id: webhookEvent._id },
    {
      $set: {
        status,
        processedAt: isProcessed ? new Date() : null,
        error,
      },
    },
  );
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
          successNotificationStatus: "pending",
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

    // Send WhatsApp notification after payment confirmation.
    // Notification failure must not affect the success page.
    try {
      await sendPaymentSuccessNotification(confirmedPayment._id);
    } catch (error) {
      console.error(
        "Could not process payment success notification:",
        error.message,
      );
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

async function razorpayWebhook(req, res) {
  let webhookEvent = null;

  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.headers["x-razorpay-signature"];

    if (!webhookSecret || !signature) {
      return res.status(400).send("Missing webhook configuration.");
    }

    // Raw body validation check
    if (!Buffer.isBuffer(req.body)) {
      console.error("Razorpay webhook body is not a Buffer.");
      return res.status(400).send("Invalid webhook body.");
    }

    const isValidSignature = await validateWebhookSignature(
      req.body,
      signature,
      webhookSecret,
    );

    if (!isValidSignature) {
      console.error("Razorpay webhook signature verification failed.");
      return res.status(400).send("Invalid signature.");
    }

    // Parse the payload only AFTER signature verification.
    const eventPayload = JSON.parse(req.body.toString("utf8"));
    const eventId = req.headers["x-razorpay-event-id"];
    const eventType = eventPayload.event;

    if (!eventId) {
      return res.status(400).send("Missing Razorpay event ID.");
    }

    try {
      webhookEvent = await WebhookEvent.create({
        eventId,
        eventType,
        status: "processing",
      });
    } catch (error) {
      if (error.code !== 11000) {
        throw error;
      }

      // This event ID has already been received.
      const existingEvent = await WebhookEvent.findOne({ eventId });

      if (existingEvent?.status === "processed") {
        return res.status(200).json({
          received: true,
          message: "Duplicate event already processed.",
        });
      }

      if (existingEvent?.status === "processing") {
        // Let Razorpay retry rather than acknowledge an event
        // whose first delivery may still fail.
        return res.status(500).json({
          received: false,
          message: "Event is currently being processed. Please retry.",
        });
      }

      if (existingEvent?.status === "failed") {
        // Allow a failed event to be retried.
        webhookEvent = await WebhookEvent.findOneAndUpdate(
          { eventId, status: "failed" },
          {
            $set: {
              status: "processing",
              processedAt: null,
              error: "",
            },
          },
          { new: true },
        );

        if (!webhookEvent) {
          return res.status(500).send("Could not retry webhook event.");
        }
      } else {
        return res.status(500).send("Could not register webhook event.");
      }
    }

    console.log("Razorpay webhook received:", {
      event: eventPayload.event,
      paymentLinkId: eventPayload.payload?.payment_link?.entity?.id,
    });

    // We only process these Payment Link lifecycle events for now.
    if (
      ![
        "payment_link.paid",
        "payment_link.expired",
        "payment_link.cancelled",
      ].includes(eventType)
    ) {
      await finishWebhookEvent(webhookEvent, "processed");
      return res.status(200).json({
        received: true,
        message: "Event ignored.",
      });
    }

    const paymentLink = eventPayload.payload?.payment_link?.entity;

    if (!paymentLink?.id || !paymentLink?.reference_id) {
      await finishWebhookEvent(
        webhookEvent,
        "failed",
        "Invalid Payment Link payload.",
      );

      return res.status(400).send("Invalid Payment Link payload.");
    }

    // Match both the Razorpay Payment Link and our internal Payment ID.
    const payment = await Payment.findOne({
      razorpayPaymentLinkId: paymentLink.id,
      method: "online",
    });

    if (!payment) {
      // This may be a duplicate event or an already-finalized payment.
      await finishWebhookEvent(
        webhookEvent,
        "failed",
        "Payment record not found.",
      );

      return res.status(500).json({
        received: false,
        message: "Payment not found or already finalized.",
      });
    }

    if (paymentLink.reference_id !== payment._id.toString()) {
      console.error("Razorpay webhook reference ID mismatch.");
      await finishWebhookEvent(
        webhookEvent,
        "failed",
        "Reference ID mismatch.",
      );
      return res.status(400).send("Reference ID mismatch.");
    }

    // SUCCESSFUL PAYMENT
    if (eventType === "payment_link.paid") {
      const razorpayPayment = eventPayload.payload?.payment?.entity;

      const isPaymentValid =
        paymentLink.status === "paid" &&
        paymentLink.amount === payment.amountPaise &&
        paymentLink.amount_paid === payment.amountPaise &&
        paymentLink.currency === payment.currency &&
        razorpayPayment?.status === "captured" &&
        razorpayPayment.amount === payment.amountPaise &&
        razorpayPayment.currency === payment.currency;

      if (!isPaymentValid) {
        console.error("Razorpay webhook payment details mismatch.");
        await finishWebhookEvent(
          webhookEvent,
          "failed",
          "Payment details mismatch.",
        );
        return res.status(400).send("Payment details mismatch.");
      }

      const updatedPayment = await Payment.findOneAndUpdate(
        {
          _id: payment._id,
          businessId: payment.businessId,
          status: { $nin: ["completed", "refunded"] },
        },
        {
          $set: {
            status: "completed",
            razorpayPaymentId: razorpayPayment.id,
            razorpayPaymentLinkStatus: paymentLink.status,
            verifiedAt: new Date(),
            successNotificationStatus: "pending",
          },
        },
        {
          new: true,
          runValidators: true,
        },
      );

      console.log(
        updatedPayment
          ? "Payment completed through Razorpay webhook."
          : "Payment was already finalized.",
      );

      // Retrieve the confirmed payment even if callback completed it first.
      const confirmedPayment =
        updatedPayment ||
        (await Payment.findOne({
          _id: payment._id,
          businessId: payment.businessId,
          status: "completed",
          razorpayPaymentId: razorpayPayment.id,
        }));

      if (!confirmedPayment) {
        throw new Error(
          "Payment could not be confirmed after processing the paid event.",
        );
      }

      await sendPaymentSuccessNotification(confirmedPayment._id);
    }

    // EXPIRED OR CANCELLED PAYMENT LINK
    if (
      eventType === "payment_link.expired" ||
      eventType === "payment_link.cancelled"
    ) {
      // Don't mark a link as failed if it has received money.
      if (paymentLink.amount_paid > 0) {
        await finishWebhookEvent(webhookEvent, "processed");
        return res.status(200).json({
          received: true,
          message: "Payment Link has received a partial payment.",
        });
      }

      const updatedPayment = await Payment.findOneAndUpdate(
        {
          _id: payment._id,
          businessId: payment.businessId,
          status: { $nin: ["completed", "refunded"] },
        },
        {
          $set: {
            status: "failed",
            razorpayPaymentLinkStatus: paymentLink.status,
            failureNotificationStatus: "pending",
          },
        },
        {
          new: true,
          runValidators: true,
        },
      );

      console.log(
        updatedPayment
          ? `Payment marked failed: ${eventType}`
          : "Payment was already finalized.",
      );

      // Retrieve the failed payment even if an earlier webhook
      // already updated its status.
      const failedPayment =
        updatedPayment ||
        (await Payment.findOne({
          _id: payment._id,
          businessId: payment.businessId,
          status: "failed",
        }));

      if (failedPayment) {
        await sendPaymentFailureNotification(failedPayment._id);
      }
    }

    await finishWebhookEvent(webhookEvent, "processed");

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error("Razorpay webhook error:", error.message);

    if (webhookEvent) {
      try {
        await finishWebhookEvent(webhookEvent, "failed", error.message);
      } catch (updateError) {
        console.error(
          "Could not update webhook event status:",
          updateError.message,
        );
      }
    }
    return res.status(500).send("Webhook processing failed.");
  }
}

module.exports = {
  razorpayCallback,
  razorpayWebhook,
};
