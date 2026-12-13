const {
  sendTextMessage,
  sendInteractiveButtons,
  sendInteractiveList,
} = require("../services/whatsappService");

const { extractMessages, classifyMessage } = require("../utils/messageParser");

const { handleOrderMessage } = require("../handlers/orderHandler");

const { handleInteractiveMessage } = require("../handlers/interactiveHandler");

const { handleTextMessage } = require("../handlers/textHandler");

const { handleUtrSubmission } = require("../handlers/paymentHandler");

const Business = require("../models/Business");
const Customer = require("../models/Customer");
const Conversation = require("../models/Conversation");
const ProcessedMessage = require("../models/ProcessedMessage");

// Webhook verification
function verifyWebhook(req, res) {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === process.env.WEBHOOK_VERIFY_TOKEN) {
    console.log("Webhook verified successfully!");
    return res.status(200).send(challenge);
  }

  return res.sendStatus(403);
}

// Receive incoming WhatsApp events
function receiveWebhook(req, res) {
  // Acknowledge Meta immediately
  res.sendStatus(200);

  // Process the event asynchronously
  processIncomingMessage(req.body).catch((error) => {
    console.error("Webhook processing failed:", error);
  });
}

// Find or create a customer
async function findOrCreateCustomer(businessId, phoneNumber) {
  return Customer.findOneAndUpdate(
    {
      businessId,
      phoneNumber,
    },
    {
      $setOnInsert: {
        businessId,
        phoneNumber,
      },
    },
    {
      new: true,
      upsert: true,
      runValidators: true,
      setDefaultsOnInsert: true,
    },
  );
}

// Find or create a conversation
async function findOrCreateConversation(businessId, customerId) {
  return Conversation.findOneAndUpdate(
    {
      businessId,
      customerId,
    },
    {
      $set: {
        lastMessageAt: new Date(),
      },
      $setOnInsert: {
        businessId,
        customerId,
      },
    },
    {
      new: true,
      upsert: true,
      runValidators: true,
      setDefaultsOnInsert: true,
    },
  );
}

// Process incoming messages
async function processIncomingMessage(body) {
  const messages = extractMessages(body);

  for (const item of messages) {
    const { message, phoneNumberId } = item;

    const sender = message.from;
    const messageType = classifyMessage(message);
    const messageId = message.id;

    let businessId;

    try {
      // Identify the business receiving this message
      const business = await Business.findOne({
        whatsappPhoneNumberId: phoneNumberId,
        isActive: true,
      }).select("_id");

      if (!business) {
        console.error(
          `No active business found for phone number ID: ${phoneNumberId}`,
        );
        continue;
      }

      businessId = business._id;

      // Register the message in MongoDB
      try {
        await ProcessedMessage.create({
          messageId,
          businessId,
          status: "processing",
        });
      } catch (error) {
        if (error.code === 11000) {
          console.log(`Duplicate message ignored: ${messageId}`);
          continue;
        }

        throw error;
      }

      // Find or create the customer
      const customer = await findOrCreateCustomer(businessId, sender);

      // Find or create the customer's conversation
      const conversation = await findOrCreateConversation(
        businessId,
        customer._id,
      );

      // Start a fresh journey after the previous order was created.
      if (conversation.currentState === "ORDER_CREATED") {
        const isPaymentSelection =
          messageType === "interactive" &&
          message.interactive?.type === "button_reply" &&
          ["PAYMENT_ONLINE", "PAYMENT_CASH"].some((prefix) =>
            message.interactive.button_reply.id.startsWith(`${prefix}:`),
          );

        if (!isPaymentSelection) {
          const updatedContext = { ...(conversation.context || {}) };

          delete updatedContext.pendingOrder;

          conversation.context = updatedContext;
          conversation.currentState = "IDLE";

          await conversation.save();

          console.log(`Customer started a fresh journey: ${sender}`);
        }
      }

      // Route the message to the appropriate handler
      switch (messageType) {
        case "order":
          await handleOrderMessage({
            message,
            sender,
            conversation,
            sendTextMessage,
            sendInteractiveButtons,
          });
          break;

        case "text": {
          const utrHandled = await handleUtrSubmission({
            message,
            sender,
            businessId,
            customerId: customer._id,
            sendTextMessage,
          });

          if (!utrHandled) {
            await handleTextMessage({
              message,
              sender,
              conversation,
              sendInteractiveButtons,
            });
          }

          break;
        }

        case "interactive":
          await handleInteractiveMessage({
            message,
            sender,
            conversation,
            sendTextMessage,
            sendInteractiveButtons,
            sendInteractiveList,
          });
          break;

        case "unsupported":
          console.log(
            `Unsupported WhatsApp message type received: ${message.type}`,
          );
          break;

        default:
          console.log("Unknown message type received.");
      }

      // Mark the message as successfully processed
      await ProcessedMessage.updateOne(
        {
          messageId,
          businessId,
        },
        {
          $set: {
            status: "processed",
            processedAt: new Date(),
            lastError: "",
          },
        },
      );

      console.log(`Message processed successfully: ${messageId}`);
    } catch (error) {
      console.error(`Failed to process message ${messageId}:`, error.message);

      // Record the failure in MongoDB
      if (businessId) {
        try {
          await ProcessedMessage.updateOne(
            {
              messageId,
              businessId,
            },
            {
              $set: {
                status: "failed",
                lastError: error.message,
              },
            },
          );
        } catch (dbError) {
          console.error(
            `Could not update failure status for ${messageId}:`,
            dbError.message,
          );
        }
      }
    }
  }
}

module.exports = {
  verifyWebhook,
  receiveWebhook,
};
