const axios = require("axios");

const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN;
const API_VERSION = process.env.GRAPH_API_VERSION || "v27.0";

// Common API request function
async function sendWhatsAppRequest(payload) {
  if (!PHONE_NUMBER_ID || !ACCESS_TOKEN) {
    throw new Error("WhatsApp API credentials are missing.");
  }

  const url = `https://graph.facebook.com/${API_VERSION}/${PHONE_NUMBER_ID}/messages`;

  try {
    const response = await axios.post(url, payload, {
      headers: {
        Authorization: `Bearer ${ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      timeout: 15000,
    });

    const messageId = response.data?.messages?.[0]?.id;

    console.log("WhatsApp message request accepted by Meta.", {
      messageId,
    });

    return response.data;
  } catch (error) {
    if (error.response) {
      // Meta returned an HTTP error response
      const apiError = error.response.data?.error;

      console.error("WhatsApp API rejected the request:", {
        status: error.response.status,
        message: apiError?.message || "Unknown API error",
        code: apiError?.code,
        errorSubcode: apiError?.error_subcode,
        type: apiError?.type,
        traceId: apiError?.fbtrace_id,
      });
    } else if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
      // Request timed out
      console.error("WhatsApp API request timed out.");
    } else if (error.request) {
      // Request was made but no response was received
      console.error("No response received from WhatsApp API:", {
        code: error.code,
      });
    } else {
      // Something went wrong while preparing the request
      console.error("WhatsApp request setup failed:", error.message);
    }

    throw error;
  }
}

// Send text message
async function sendTextMessage(to, message) {
  if (typeof message !== "string" || !message.trim()) {
    throw new TypeError("WhatsApp text message must be a non-empty string.");
  }

  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: {
      body: message,
    },
  };

  return sendWhatsAppRequest(payload);
}

// Send interactive reply buttons
async function sendInteractiveButtons(to, body, buttons) {
  if (typeof body !== "string" || !body.trim()) {
    throw new TypeError("Interactive message body must be a non-empty string.");
  }

  if (!Array.isArray(buttons) || buttons.length < 1 || buttons.length > 3) {
    throw new TypeError("Interactive messages require 1 to 3 buttons.");
  }

  for (const button of buttons) {
    if (
      typeof button.id !== "string" ||
      typeof button.title !== "string" ||
      !button.id.trim() ||
      !button.title.trim() ||
      button.title.length > 20
    ) {
      throw new TypeError(
        "Each button requires a valid ID and title (maximum 20 characters).",
      );
    }
  }

  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body },
      action: {
        buttons: buttons.map((button) => ({
          type: "reply",
          reply: {
            id: button.id,
            title: button.title,
          },
        })),
      },
    },
  };

  return sendWhatsAppRequest(payload);
}

async function sendInteractiveList(to, body, buttonText, sections) {
  if (typeof body !== "string" || !body.trim()) {
    throw new TypeError("List message body must be a non-empty string.");
  }

  if (
    typeof buttonText !== "string" ||
    !buttonText.trim() ||
    buttonText.length > 20
  ) {
    throw new TypeError("List button text must be 1-20 characters.");
  }

  if (!Array.isArray(sections) || sections.length < 1) {
    throw new TypeError("At least one list section is required.");
  }

  const totalRows = sections.reduce(
    (total, section) => total + (section.rows?.length || 0),
    0,
  );

  if (totalRows < 1 || totalRows > 10) {
    throw new TypeError("A WhatsApp list must contain 1-10 rows in total.");
  }

  for (const section of sections) {
    if (
      typeof section.title !== "string" ||
      !section.title.trim() ||
      !Array.isArray(section.rows) ||
      section.rows.length < 1
    ) {
      throw new TypeError(
        "Each section requires a title and at least one row.",
      );
    }

    for (const row of section.rows) {
      if (
        typeof row.id !== "string" ||
        !row.id.trim() ||
        row.id.length > 200 ||
        typeof row.title !== "string" ||
        !row.title.trim() ||
        row.title.length > 24 ||
        (row.description !== undefined &&
          (typeof row.description !== "string" || row.description.length > 72))
      ) {
        throw new TypeError(
          "Invalid list row. Check its ID, title, and description.",
        );
      }
    }
  }

  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "list",
      body: {
        text: body,
      },
      action: {
        button: buttonText,
        sections: sections.map((section) => ({
          title: section.title,
          rows: section.rows.map((row) => ({
            id: row.id,
            title: row.title,
            ...(row.description ? { description: row.description } : {}),
          })),
        })),
      },
    },
  };

  return sendWhatsAppRequest(payload);
}

module.exports = {
  sendTextMessage,
  sendInteractiveButtons,
  sendInteractiveList,
};
