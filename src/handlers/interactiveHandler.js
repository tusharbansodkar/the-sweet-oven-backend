const Order = require("../models/Order");
const Business = require("../models/Business");
const Product = require("../models/Product");
const { handlePaymentSelection } = require("./paymentHandler");

async function revalidatePendingOrder(conversation) {
  const pendingOrder = conversation.context?.pendingOrder;
  const productIds = pendingOrder.items.map((item) => item.productId);

  const products = await Product.find({
    _id: { $in: productIds },
    businessId: conversation.businessId,
  }).select("_id name unit pricePaise isAvailable");

  const productMap = new Map(
    products.map((product) => [product._id.toString(), product]),
  );

  const updatedItems = [];
  let hasPriceChanged = false;

  for (const item of pendingOrder.items) {
    const product = productMap.get(item.productId.toString());

    // Product no longer exists or is unavailable.
    if (!product || !product.isAvailable) {
      return {
        valid: false,
        reason: "PRODUCT_UNAVAILABLE",
        productName: item.name,
      };
    }

    if (!Number.isSafeInteger(product.pricePaise) || product.pricePaise < 0) {
      throw new Error(`Invalid price for product: ${product.name}`);
    }

    const lineTotalPaise = product.pricePaise * item.quantity;

    if (!Number.isSafeInteger(lineTotalPaise)) {
      throw new Error(`Invalid line total for product: ${product.name}`);
    }

    if (product.pricePaise !== item.unitPricePaise) {
      hasPriceChanged = true;
    }

    updatedItems.push({
      ...item,
      name: product.name,
      unit: product.unit,
      unitPricePaise: product.pricePaise,
      lineTotalPaise,
    });
  }

  const totalPaise = updatedItems.reduce(
    (total, item) => total + item.lineTotalPaise,
    0,
  );

  if (!Number.isSafeInteger(totalPaise)) {
    throw new Error("Invalid order total.");
  }

  return {
    valid: true,
    hasPriceChanged,
    updatedItems,
    totalPaise,
  };
}

async function createOrGetOrder(conversation) {
  const pendingOrder = conversation.context?.pendingOrder;

  if (!pendingOrder?.cartId) {
    throw new Error("Pending cart ID is missing.");
  }

  const business = await Business.findById(conversation.businessId).select(
    "currency",
  );

  if (!business) {
    throw new Error("Business not found.");
  }

  const orderData = {
    businessId: conversation.businessId,
    customerId: conversation.customerId,
    conversationId: conversation._id,
    cartId: pendingOrder.cartId,
    items: pendingOrder.items.map((item) => ({
      productId: item.productId,
      retailerId: item.retailerId,
      productName: item.name,
      unit: item.unit,
      quantity: item.quantity,
      unitPricePaise: item.unitPricePaise,
      lineTotalPaise: item.lineTotalPaise,
    })),
    subtotalPaise: pendingOrder.totalPaise,
    deliveryFeePaise: 0,
    discountPaise: 0,
    totalPaise: pendingOrder.totalPaise,
    currency: business.currency,
    fulfilmentType: "pickup",
  };

  try {
    const order = await Order.findOneAndUpdate(
      {
        businessId: conversation.businessId,
        cartId: pendingOrder.cartId,
      },
      {
        $setOnInsert: orderData,
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    );

    return order;
  } catch (error) {
    // Another simultaneous request may have created this order.
    if (error.code === 11000) {
      const existingOrder = await Order.findOne({
        businessId: conversation.businessId,
        cartId: pendingOrder.cartId,
      });

      if (existingOrder) {
        return existingOrder;
      }
    }

    throw error;
  }
}

async function handleInteractiveMessage({
  message,
  sender,
  conversation,
  sendTextMessage,
  sendInteractiveButtons,
  sendInteractiveList,
}) {
  const interactive = message.interactive;

  // Handle incoming list replies
  if (interactive?.type === "list_reply") {
    const listReply = interactive.list_reply;
    const selectedId = listReply?.id;
    const selectedTitle = listReply?.title;

    if (!selectedId) return;

    console.log("Customer:", sender);
    console.log("Selected category:", selectedId);
    console.log("Category title:", selectedTitle);

    switch (selectedId) {
      case "CAKES":
        await sendTextMessage(
          sender,
          "🎂 Great choice! You've selected Cakes. We'll show you our available cakes shortly.",
        );
        break;

      case "PASTRIES":
        await sendTextMessage(
          sender,
          "🍰 Delicious! You've selected Pastries. We'll show you our available pastries shortly.",
        );
        break;

      case "COOKIES_BROWNIES":
        await sendTextMessage(
          sender,
          "🍪 You've selected Cookies & Brownies. Sweet treats coming up!",
        );
        break;

      case "SPECIAL_TREATS":
        await sendTextMessage(
          sender,
          "🧁 You've selected Special Treats. Something delicious is waiting for you!",
        );
        break;

      case "VIEW_ALL":
        await sendTextMessage(
          sender,
          "🥐 You've selected View All Products. We'll show you our complete catalogue shortly.",
        );
        break;

      default:
        console.log("Unknown list reply ID:", selectedId);

        await sendTextMessage(
          sender,
          "Sorry, I couldn't understand your selection. Please try again.",
        );
    }

    return;
  }

  // Ignore unsupported interactive message types
  if (interactive?.type !== "button_reply") return;

  const buttonId = interactive.button_reply?.id;
  console.log("Received button reply:", buttonId);

  if (!buttonId) return;

  console.log("Customer:", sender);
  console.log("Selected button:", buttonId);

  // Handle payment selections separately because their IDs
  // contain a dynamic order ID.
  if (
    buttonId.startsWith("PAYMENT_ONLINE:") ||
    buttonId.startsWith("PAYMENT_CASH:")
  ) {
    await handlePaymentSelection({
      buttonId,
      sender,
      businessId: conversation.businessId,
      customerId: conversation.customerId,
    });

    return;
  }

  switch (buttonId) {
    case "EXPLORE":
      await sendInteractiveList(
        sender,
        "Yummy! 😋 What would you like to explore?",
        "View Categories",
        [
          {
            title: "Our Categories",
            rows: [
              {
                id: "CAKES",
                title: "Cakes 🎂",
                description: "Birthday and celebration cakes",
              },
              {
                id: "PASTRIES",
                title: "Pastries 🍰",
                description: "Freshly baked pastries",
              },
              {
                id: "COOKIES_BROWNIES",
                title: "Cookies & Brownies 🍪",
                description: "Delicious everyday treats",
              },
              {
                id: "SPECIAL_TREATS",
                title: "Special Treats 🧁",
                description: "Cupcakes and more",
              },
              {
                id: "VIEW_ALL",
                title: "View All Products 🥐",
                description: "Explore our complete catalogue",
              },
            ],
          },
        ],
      );
      break;

    case "ORDER":
      await sendInteractiveButtons(
        sender,
        "Great! 🛍️ How would you like to place your order?",
        [
          { id: "CATALOGUE", title: "Catalogue" },
          { id: "CHAT_ORDER", title: "Chat Ordering" },
          { id: "BACK_MENU", title: "Main Menu" },
        ],
      );
      break;

    case "SUPPORT":
      await sendInteractiveButtons(
        sender,
        "We're happy to help! ❤️ What do you need assistance with?",
        [
          { id: "TRACK_ORDER", title: "Track Order" },
          { id: "CUSTOM_CAKE", title: "Custom Cake" },
          { id: "HUMAN_SUPPORT", title: "Talk to Team" },
        ],
      );
      break;

    case "REPLACE_PENDING_CART": {
      const context = conversation.context || {};

      const { replacementOrder: candidateOrder, ...remainingContext } = context;

      // Validate the replacement request.
      if (
        conversation.currentState !== "AWAITING_CART_REPLACEMENT_DECISION" ||
        !candidateOrder?.cartId ||
        !Array.isArray(candidateOrder.items) ||
        candidateOrder.items.length === 0 ||
        !Number.isSafeInteger(candidateOrder.totalPaise)
      ) {
        await sendTextMessage(
          sender,
          "This cart replacement request is no longer valid. Please submit your cart again. ❤️",
        );
        break;
      }

      // Promote the new cart and remove replacement data.
      conversation.context = {
        ...remainingContext,
        pendingOrder: candidateOrder,
      };

      delete conversation.context.replacementPreviousState;

      conversation.currentState = "AWAITING_CUSTOMER_CONFIRMATION";
      conversation.lastMessageAt = new Date();

      await conversation.save();

      // Generate the new order summary.
      const productSummary = candidateOrder.items
        .map(
          (item) =>
            `• ${item.name} × ${item.quantity} — ₹${(
              item.lineTotalPaise / 100
            ).toFixed(2)}`,
        )
        .join("\n");

      const summaryMessage =
        "🛍️ *THE SWEET OVEN — UPDATED ORDER SUMMARY*\n\n" +
        "Your previous cart has been replaced successfully!\n\n" +
        `${productSummary}\n\n` +
        `*Total: ₹${(candidateOrder.totalPaise / 100).toFixed(2)}*\n\n` +
        "Please review your new cart and confirm your order. ❤️";

      await sendInteractiveButtons(sender, summaryMessage, [
        { id: "CONFIRM_ORDER", title: "Confirm Order" },
        { id: "MODIFY_CART", title: "Modify Cart" },
      ]);

      console.log("Pending cart replaced:", candidateOrder.cartId);
      break;
    }

    case "KEEP_CURRENT_CART": {
      const context = conversation.context || {};
      const pendingOrder = context.pendingOrder;
      const previousState = context.replacementPreviousState;

      const allowedPreviousStates = [
        "AWAITING_CUSTOMER_CONFIRMATION",
        "AWAITING_PRICE_RECONFIRMATION",
        "CUSTOMER_CONFIRMED",
      ];

      // Validate the replacement decision.
      if (
        conversation.currentState !== "AWAITING_CART_REPLACEMENT_DECISION" ||
        !context.replacementOrder ||
        !pendingOrder ||
        pendingOrder.orderId
      ) {
        await sendTextMessage(
          sender,
          "This cart replacement request is no longer valid. Please review your current cart again. ❤️",
        );
        break;
      }

      // Ensure we restore a legitimate previous state.
      if (!allowedPreviousStates.includes(previousState)) {
        await sendTextMessage(
          sender,
          "We couldn't restore your previous cart confirmation. Please contact our team for assistance. ❤️",
        );
        break;
      }

      // Remove the proposed replacement and preserve the original cart.
      const {
        replacementOrder,
        replacementPreviousState,
        ...remainingContext
      } = context;

      conversation.context = remainingContext;
      conversation.currentState = previousState;
      conversation.lastMessageAt = new Date();

      await conversation.save();

      // Re-display the original cart summary.
      const productSummary = pendingOrder.items
        .map(
          (item) =>
            `• ${item.name} × ${item.quantity} — ₹${(
              item.lineTotalPaise / 100
            ).toFixed(2)}`,
        )
        .join("\n");

      const summaryMessage =
        "No problem! ❤️ Your original cart is unchanged.\n\n" +
        `${productSummary}\n\n` +
        `*Total: ₹${(pendingOrder.totalPaise / 100).toFixed(2)}*\n\n` +
        "You can confirm your existing cart or modify it.";

      // Preserve the original price-reconfirmation requirement.
      const confirmationButton =
        previousState === "AWAITING_PRICE_RECONFIRMATION"
          ? { id: "CONFIRM_UPDATED_ORDER", title: "Confirm Order" }
          : { id: "CONFIRM_ORDER", title: "Confirm Order" };

      await sendInteractiveButtons(sender, summaryMessage, [
        confirmationButton,
        { id: "MODIFY_CART", title: "Modify Cart" },
      ]);

      console.log("Original pending cart retained:", pendingOrder.cartId);
      break;
    }

    case "CONFIRM_ORDER":
    case "CONFIRM_UPDATED_ORDER": {
      try {
        const pendingOrder = conversation.context?.pendingOrder;

        if (!pendingOrder) {
          await sendTextMessage(
            sender,
            "We couldn't find your pending cart. Please open our catalogue and submit your cart again. ❤️",
          );
          break;
        }

        if (
          conversation.currentState === "ORDER_CREATED" ||
          pendingOrder.orderId
        ) {
          await sendTextMessage(
            sender,
            "We've already received your order! ❤️ Our team will verify its availability shortly.",
          );
          break;
        }

        if (
          buttonId === "CONFIRM_UPDATED_ORDER" &&
          conversation.currentState !== "AWAITING_PRICE_RECONFIRMATION"
        ) {
          await sendTextMessage(
            sender,
            "This updated confirmation is no longer valid. Please review your current cart again. ❤️",
          );
          break;
        }

        if (
          buttonId === "CONFIRM_ORDER" &&
          conversation.currentState === "AWAITING_PRICE_RECONFIRMATION"
        ) {
          await sendTextMessage(
            sender,
            "Your cart has updated prices. Please review the latest summary before confirming. ❤️",
          );
          break;
        }

        if (
          buttonId === "CONFIRM_ORDER" &&
          !["AWAITING_CUSTOMER_CONFIRMATION", "CUSTOMER_CONFIRMED"].includes(
            conversation.currentState,
          )
        ) {
          await sendTextMessage(
            sender,
            "Your cart is not currently awaiting confirmation. Please submit your cart again. ❤️",
          );
          break;
        }

        // Revalidate products and prices before creating the order.
        const validation = await revalidatePendingOrder(conversation);

        // Stop if a product was removed or is no longer available.
        if (!validation.valid) {
          conversation.currentState = "AWAITING_PRICE_RECONFIRMATION";
          conversation.lastMessageAt = new Date();

          await conversation.save();

          await sendTextMessage(
            sender,
            `Sorry! ${validation.productName} is no longer available. Please update your cart in our catalogue and submit it again. ❤️`,
          );

          break;
        }

        // If any price changed, update the pending cart and request confirmation again.
        if (validation.hasPriceChanged) {
          const updatedPendingOrder = {
            ...pendingOrder,
            items: validation.updatedItems,
            totalPaise: validation.totalPaise,
            priceRevalidatedAt: new Date(),
          };

          conversation.context = {
            ...conversation.context,
            pendingOrder: updatedPendingOrder,
          };

          // Keep the conversation in the reconfirmation state.
          conversation.currentState = "AWAITING_PRICE_RECONFIRMATION";
          conversation.lastMessageAt = new Date();

          await conversation.save();

          const orderSummary = updatedPendingOrder.items
            .map(
              (item) =>
                `• ${item.name} × ${item.quantity} — ₹${(
                  item.lineTotalPaise / 100
                ).toFixed(2)}`,
            )
            .join("\n");

          const summaryMessage =
            `⚠️ Some product prices have changed since you submitted your cart.\n\n` +
            `Here is your updated order summary:\n\n` +
            `${orderSummary}` +
            `\n\n` +
            `New Total: ₹${(updatedPendingOrder.totalPaise / 100).toFixed(2)}\n\n` +
            `Please review the updated prices and confirm your order again. ❤️`;

          await sendInteractiveButtons(sender, summaryMessage, [
            { id: "CONFIRM_UPDATED_ORDER", title: "Confirm Order" },
            { id: "MODIFY_CART", title: "Modify Cart" },
          ]);

          console.log("Cart prices updated; customer reconfirmation required.");
          break;
        }

        // Prices and availability are unchanged. Create the permanent order.
        const order = await createOrGetOrder(conversation);

        // Save the permanent order reference in the conversation.
        conversation.context = {
          ...conversation.context,
          pendingOrder: {
            ...pendingOrder,
            orderId: order._id,
            confirmedAt: pendingOrder.confirmedAt || new Date(),
          },
        };

        conversation.currentState = "ORDER_CREATED";
        conversation.lastMessageAt = new Date();

        await conversation.save();

        const orderReference = order._id.toString().slice(-6).toUpperCase();

        await sendTextMessage(
          sender,
          "Thank you for ordering from The Sweet Oven! 🎉\n\n" +
            `Your order *${orderReference}* has been received successfully.\n\n` +
            "📦 Fulfilment: Pickup\n" +
            "💰 Total: ₹" +
            (order.totalPaise / 100).toFixed(2) +
            "\n\n" +
            "Our team will verify product availability and confirm your order shortly. ❤️",
        );

        console.log("Order created/retrieved successfully:", order._id);
        console.log("Customer:", sender);
      } catch (error) {
        console.error("Order creation failed:", error);

        await sendTextMessage(
          sender,
          "We're sorry, but we couldn't process your order right now. Please try again in a moment or contact our team. ❤️",
        );
      }

      break;
    }

    case "MODIFY_CART": {
      const pendingOrder = conversation.context?.pendingOrder;

      if (!pendingOrder) {
        await sendTextMessage(
          sender,
          "We couldn't find your pending cart. Please open our catalogue and submit your cart again. ❤️",
        );
        break;
      }

      if (
        conversation.currentState === "ORDER_CREATED" ||
        pendingOrder.orderId
      ) {
        await sendTextMessage(
          sender,
          "Your cart has already been confirmed. Please contact our team if you need to make any changes. ❤️",
        );
        break;
      }

      if (
        conversation.currentState !== "AWAITING_CUSTOMER_CONFIRMATION" &&
        conversation.currentState !== "AWAITING_UPDATED_CART" &&
        conversation.currentState !== "AWAITING_PRICE_RECONFIRMATION"
      ) {
        await sendTextMessage(
          sender,
          "Your cart cannot be modified at this stage. Please submit your cart again. ❤️",
        );
        break;
      }

      conversation.currentState = "AWAITING_UPDATED_CART";
      conversation.lastMessageAt = new Date();

      await conversation.save();

      await sendTextMessage(
        sender,
        "No problem! 😊\n\n" +
          "You can modify your cart directly in our WhatsApp catalogue:\n\n" +
          "1. Open The Sweet Oven catalogue.\n" +
          "2. Add or remove products as needed.\n" +
          "3. Submit your updated cart.\n\n" +
          "We'll prepare a fresh order summary for you! ❤️",
      );

      console.log("Customer requested cart modification:", sender);
      break;
    }

    default:
      console.log("Unknown button ID:", buttonId);

      await sendTextMessage(
        sender,
        "Sorry, I couldn't understand your selection. Please type 'Hi' to see the main menu.",
      );
  }
}

module.exports = { handleInteractiveMessage };
