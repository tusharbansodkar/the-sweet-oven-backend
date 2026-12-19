const Product = require("../models/Product");
const { randomUUID } = require("crypto");
const { handlePaymentSelection } = require("./paymentHandler");
const { formatPrice } = require("../utils/formatPrice");
const {
  createOrGetOrder,
  revalidatePendingOrder,
} = require("../utils/orderUtils");
const {
  sendExploreProducts,
  addExploreSelectionToCart,
} = require("../utils/exploreUtils");

const EXPLORE_CATEGORIES = {
  CAKES: "cakes",
  PASTRIES: "pastries",
  COOKIES_BROWNIES: "brownies-cookies",
  SPECIAL_TREATS: "special-treats",
};

function getValidSelectedCartItem(conversation) {
  const pendingOrder = conversation.context?.pendingOrder;
  const selection = conversation.context?.selectedCartItem;

  if (
    conversation.currentState !== "AWAITING_CUSTOMER_CONFIRMATION" ||
    pendingOrder?.orderId ||
    !pendingOrder?.cartId ||
    !Array.isArray(pendingOrder.items) ||
    !selection ||
    selection.cartId !== pendingOrder.cartId ||
    !Number.isSafeInteger(selection.itemIndex) ||
    selection.itemIndex < 0 ||
    selection.itemIndex >= pendingOrder.items.length
  ) {
    return null;
  }

  const item = pendingOrder.items[selection.itemIndex];

  if (
    !item?.productId ||
    item.productId.toString() !== selection.productId?.toString() ||
    item.quantity !== selection.quantity
  ) {
    return null;
  }

  return {
    pendingOrder,
    selection,
    item,
  };
}

async function sendPendingCartSummary({
  sender,
  conversation,
  sendTextMessage,
  sendInteractiveList,
}) {
  const pendingOrder = conversation.context?.pendingOrder;

  if (!pendingOrder || !Array.isArray(pendingOrder.items)) {
    await sendTextMessage(
      sender,
      "You don't have an active cart right now. Explore our menu to add something delicious! ❤️",
    );
    return;
  }

  if (
    conversation.currentState !== "AWAITING_CUSTOMER_CONFIRMATION" ||
    pendingOrder.orderId
  ) {
    await sendTextMessage(
      sender,
      "Your cart cannot be managed at this stage. Please complete your current order process first. ❤️",
    );
    return;
  }

  if (pendingOrder.items.length === 0) {
    await sendTextMessage(
      sender,
      "Your cart is empty. Explore our menu to add something delicious! ❤️",
    );
    return;
  }

  // WhatsApp interactive lists support a maximum of 10 rows.
  if (pendingOrder.items.length > 10) {
    await sendTextMessage(
      sender,
      "Your cart contains more than 10 items. Please use Modify Cart to manage it through our catalogue. ❤️",
    );
    return;
  }

  const rows = pendingOrder.items.map((item, index) => ({
    id: `CART_ITEM:${index}`,
    title: item.name.slice(0, 24),
    description: `Qty: ${item.quantity} | ${formatPrice(
      item.lineTotalPaise,
    )}`.slice(0, 72),
  }));

  await sendInteractiveList(
    sender,
    `🛍️ Your cart total is ${formatPrice(
      pendingOrder.totalPaise,
    )}.\n\nSelect an item to manage it.`,
    "Manage Cart",
    [
      {
        title: "Your Cart Items",
        rows,
      },
    ],
  );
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

    if (selectedId.startsWith("CART_ITEM:")) {
      const itemIndex = Number(selectedId.replace("CART_ITEM:", ""));

      const pendingOrder = conversation.context?.pendingOrder;

      // Validate the cart before processing the selection.
      if (
        conversation.currentState !== "AWAITING_CUSTOMER_CONFIRMATION" ||
        pendingOrder?.orderId ||
        !Array.isArray(pendingOrder?.items) ||
        !Number.isSafeInteger(itemIndex) ||
        itemIndex < 0 ||
        itemIndex >= pendingOrder.items.length
      ) {
        await sendTextMessage(
          sender,
          "This cart selection is no longer valid. Please open Manage Cart again. ❤️",
        );
        return;
      }

      const selectedItem = pendingOrder.items[itemIndex];

      // Remember exactly which cart item the customer selected.
      conversation.context = {
        ...conversation.context,
        selectedCartItem: {
          cartId: pendingOrder.cartId,
          productId: selectedItem.productId,
          itemIndex,
          quantity: selectedItem.quantity,
        },
      };

      conversation.lastMessageAt = new Date();

      await conversation.save();

      await sendInteractiveButtons(
        sender,
        `Would you like to remove *${selectedItem.name}* from your cart?\n\n` +
          `Quantity: ${selectedItem.quantity}\n` +
          `Price: ${formatPrice(selectedItem.lineTotalPaise)}`,
        [
          { id: "CONFIRM_REMOVE_ITEM", title: "Remove Item" },
          { id: "KEEP_SELECTED_ITEM", title: "Keep Item" },
        ],
      );

      return;

      return;
    }

    console.log("Selected category:", selectedId);
    console.log("Category title:", selectedTitle);

    switch (selectedId) {
      case "CAKES": {
        const category = EXPLORE_CATEGORIES[selectedId] || null;

        await sendExploreProducts({
          sender,
          businessId: conversation.businessId,
          category,
          sendTextMessage,
          sendInteractiveList,
        });

        break;
      }

      case "PASTRIES": {
        const category = EXPLORE_CATEGORIES[selectedId] || null;

        await sendExploreProducts({
          sender,
          businessId: conversation.businessId,
          category,
          sendTextMessage,
          sendInteractiveList,
        });

        break;
      }

      case "COOKIES_BROWNIES": {
        const category = EXPLORE_CATEGORIES[selectedId] || null;

        await sendExploreProducts({
          sender,
          businessId: conversation.businessId,
          category,
          sendTextMessage,
          sendInteractiveList,
        });

        break;
      }

      case "SPECIAL_TREATS": {
        const category = EXPLORE_CATEGORIES[selectedId] || null;

        await sendExploreProducts({
          sender,
          businessId: conversation.businessId,
          category,
          sendTextMessage,
          sendInteractiveList,
        });

        break;
      }

      case "VIEW_ALL": {
        const category = EXPLORE_CATEGORIES[selectedId] || null;

        await sendExploreProducts({
          sender,
          businessId: conversation.businessId,
          category,
          sendTextMessage,
          sendInteractiveList,
        });

        break;
      }

      case selectedId.startsWith("PRODUCT:") ? selectedId : "": {
        const productId = selectedId.replace("PRODUCT:", "");

        const product = await Product.findOne({
          _id: productId,
          businessId: conversation.businessId,
          isAvailable: true,
        }).lean();

        if (!product) {
          await sendTextMessage(
            sender,
            "Sorry, this product is currently unavailable. Please explore our menu again.",
          );
          break;
        }

        conversation.context = {
          ...conversation.context,
          exploreSelection: {
            productId: product._id,
          },
        };

        await conversation.save();

        const price = formatPrice(product.pricePaise);

        const productDetails = [
          `*${product.name}*`,
          "",
          product.description,
          `Price: ${price}`,
          `Unit: ${product.unit}`,
        ]
          .filter(Boolean)
          .join("\n");

        await sendTextMessage(sender, productDetails);

        await sendInteractiveButtons(
          sender,
          "What would you like to do next?",
          [
            { id: "ADD_TO_ORDER", title: "Add to Order" },
            { id: "EXPLORE", title: "Explore More" },
            { id: "BACK_MENU", title: "Main Menu" },
          ],
        );

        break;
      }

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

  if (buttonId.startsWith("EXPLORE_QUANTITY:")) {
    const quantity = Number(buttonId.replace("EXPLORE_QUANTITY:", ""));

    const selectedProductId = conversation.context?.exploreSelection?.productId;

    if (
      !selectedProductId ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      quantity > 3
    ) {
      await sendTextMessage(
        sender,
        "Sorry, this quantity selection is invalid. Please select your product again.",
      );

      return;
    }

    const product = await Product.findOne({
      _id: selectedProductId,
      businessId: conversation.businessId,
      isAvailable: true,
    }).lean();

    if (!product) {
      await sendTextMessage(
        sender,
        "Sorry, this product is currently unavailable. Please explore our menu again.",
      );

      return;
    }

    await addExploreSelectionToCart({
      sender,
      conversation,
      productId: product._id,
      quantity,
      sendTextMessage,
      sendInteractiveButtons,
    });

    return;
  }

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

  if (buttonId === "KEEP_SELECTED_ITEM" || buttonId === "CONFIRM_REMOVE_ITEM") {
    const selected = getValidSelectedCartItem(conversation);

    if (!selected) {
      await sendTextMessage(
        sender,
        "This cart selection is no longer valid. Please open Manage Cart and select an item again. ❤️",
      );
      return;
    }

    const { pendingOrder, selection, item } = selected;

    // Customer decided to keep the item.
    if (buttonId === "KEEP_SELECTED_ITEM") {
      const { selectedCartItem, ...remainingContext } =
        conversation.context || {};

      conversation.context = remainingContext;
      conversation.lastMessageAt = new Date();

      await conversation.save();

      await sendTextMessage(
        sender,
        `No problem! ❤️ *${item.name}* will remain in your cart.`,
      );

      await sendPendingCartSummary({
        sender,
        conversation,
        sendTextMessage,
        sendInteractiveList,
      });

      return;
    }

    // Customer confirmed removal.
    // Recalculate remaining item totals using their saved price snapshots.
    const remainingItems = [];
    let totalPaise = 0;
    let invalidCart = false;

    for (let index = 0; index < pendingOrder.items.length; index++) {
      if (index === selection.itemIndex) {
        continue;
      }

      const cartItem = pendingOrder.items[index];

      if (
        !Number.isSafeInteger(cartItem.quantity) ||
        cartItem.quantity <= 0 ||
        !Number.isSafeInteger(cartItem.unitPricePaise) ||
        cartItem.unitPricePaise < 0
      ) {
        invalidCart = true;
        break;
      }

      const lineTotalPaise = cartItem.unitPricePaise * cartItem.quantity;

      if (!Number.isSafeInteger(lineTotalPaise)) {
        invalidCart = true;
        break;
      }

      totalPaise += lineTotalPaise;

      if (!Number.isSafeInteger(totalPaise)) {
        invalidCart = true;
        break;
      }

      remainingItems.push({
        ...cartItem,
        lineTotalPaise,
      });
    }

    if (invalidCart) {
      await sendTextMessage(
        sender,
        "We couldn't safely update your cart. No changes have been made. Please contact our team for assistance. ❤️",
      );
      return;
    }

    // Remove the temporary selection.
    const {
      selectedCartItem,
      pendingOrder: currentPendingOrder,
      ...remainingContext
    } = conversation.context || {};

    // If the last item was removed, clear the pending cart.
    if (remainingItems.length === 0) {
      conversation.context = remainingContext;
      conversation.currentState = "IDLE";
      conversation.lastMessageAt = new Date();

      await conversation.save();

      await sendTextMessage(
        sender,
        `*${item.name}* has been removed successfully. ❤️\n\n` +
          "Your cart is now empty.\n\n" +
          "You can explore our menu again whenever you're ready!",
      );

      return;
    }

    // Save the updated cart and recalculated total.
    conversation.context = {
      ...remainingContext,
      pendingOrder: {
        ...pendingOrder,
        items: remainingItems,
        totalPaise,
      },
    };

    conversation.lastMessageAt = new Date();

    await conversation.save();

    await sendTextMessage(
      sender,
      `*${item.name}* has been removed from your cart successfully. ❤️`,
    );

    // Display the updated cart.
    await sendPendingCartSummary({
      sender,
      conversation,
      sendTextMessage,
      sendInteractiveList,
    });

    return;
  }

  switch (buttonId) {
    case "MANAGE_CART":
      await sendPendingCartSummary({
        sender,
        conversation,
        sendTextMessage,
        sendInteractiveList,
      });
      break;

    case "ADD_TO_ORDER": {
      const selectedProductId =
        conversation.context?.exploreSelection?.productId;

      if (!selectedProductId) {
        await sendTextMessage(
          sender,
          "Sorry, we couldn't identify your selected product. Please explore our menu again.",
        );
        break;
      }

      // Fetch the product again to verify availability.
      const product = await Product.findOne({
        _id: selectedProductId,
        businessId: conversation.businessId,
        isAvailable: true,
      }).lean();

      if (!product) {
        await sendTextMessage(
          sender,
          "Sorry, this product is currently unavailable. Please explore our menu again.",
        );

        break;
      }

      await sendInteractiveButtons(
        sender,
        `How many units of *${product.name}* would you like?`,
        [
          { id: "EXPLORE_QUANTITY:1", title: "1" },
          { id: "EXPLORE_QUANTITY:2", title: "2" },
          { id: "EXPLORE_QUANTITY:3", title: "3" },
        ],
      );

      break;
    }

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
