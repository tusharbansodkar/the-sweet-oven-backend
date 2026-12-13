function extractMessages(body) {
  // Validate the root payload
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    console.error("Invalid webhook payload.");
    return [];
  }

  if (!Array.isArray(body.entry)) {
    console.log("Webhook payload contains no valid entries.");
    return [];
  }

  const messages = [];

  for (const entry of body.entry) {
    if (!entry || !Array.isArray(entry.changes)) {
      continue;
    }

    for (const change of entry.changes) {
      const value = change?.value;
      const incomingMessages = value?.messages;

      if (!Array.isArray(incomingMessages)) {
        continue;
      }

      // Extract the receiving WhatsApp Business phone number ID
      const phoneNumberId = value?.metadata?.phone_number_id;

      if (typeof phoneNumberId !== "string" || !phoneNumberId.trim()) {
        console.warn("Missing or invalid phone number ID.");
        continue;
      }

      for (const message of incomingMessages) {
        // Validate basic message structure
        if (!message || typeof message !== "object" || Array.isArray(message)) {
          console.warn("Invalid message object received.");
          continue;
        }

        if (
          typeof message.id !== "string" ||
          !message.id.trim() ||
          typeof message.from !== "string" ||
          !message.from.trim() ||
          typeof message.type !== "string" ||
          !message.type.trim()
        ) {
          console.warn("Message is missing required fields.");
          continue;
        }

        messages.push({
          message,
          phoneNumberId,
        });
      }
    }
  }

  return messages;
}

function classifyMessage(message) {
  const supportedTypes = ["text", "interactive", "order"];

  if (supportedTypes.includes(message?.type)) {
    return message.type;
  }

  return "unsupported";
}

module.exports = {
  extractMessages,
  classifyMessage,
};
