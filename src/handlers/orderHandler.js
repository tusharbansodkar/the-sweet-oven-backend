const { randomUUID } = require("crypto");
const Product = require("../models/Product");

function formatCurrency(amountInPaise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(amountInPaise / 100);
}

async function handleOrderMessage({
  message,
  sender,
  conversation,
  sendTextMessage,
  sendInteractiveButtons,
}) {
  const productItems = message.order?.product_items;

  console.log("\n--- PROCESSING CATALOGUE ORDER ---");
  console.log("Customer:", sender);

  // Validate the incoming cart
  if (!Array.isArray(productItems) || productItems.length === 0) {
    await sendTextMessage(
      sender,
      "Sorry, we couldn't read your cart. Please try submitting it again.",
    );
    return;
  }

  if (!conversation?.businessId) {
    throw new Error("Business information missing from conversation.");
  }

  // Validate product IDs and quantities
  for (const item of productItems) {
    if (
      typeof item.product_retailer_id !== "string" ||
      !item.product_retailer_id.trim() ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0
    ) {
      await sendTextMessage(
        sender,
        "Sorry, one or more items in your cart are invalid. Please review your cart and try again.",
      );
      return;
    }
  }

  // Collect unique retailer IDs
  const retailerIds = [
    ...new Set(productItems.map((item) => item.product_retailer_id)),
  ];

  // Fetch available products belonging to this business
  const products = await Product.find({
    businessId: conversation.businessId,
    retailerId: { $in: retailerIds },
    isAvailable: true,
  });

  // Create a lookup map for quick product access
  const productMap = new Map(
    products.map((product) => [product.retailerId, product]),
  );

  const cartItems = [];

  for (const item of productItems) {
    const product = productMap.get(item.product_retailer_id);

    // Reject unknown or unavailable products
    if (!product) {
      console.log("Unknown or unavailable product:", item.product_retailer_id);

      await sendTextMessage(
        sender,
        "Sorry, one or more products in your cart are unavailable or could not be verified. Please review your cart and try again.",
      );

      return;
    }

    const lineTotalPaise = product.pricePaise * item.quantity;

    if (!Number.isSafeInteger(lineTotalPaise)) {
      await sendTextMessage(
        sender,
        "Sorry, the cart total could not be calculated safely. Please contact our team.",
      );
      return;
    }

    cartItems.push({
      productId: product._id,
      retailerId: product.retailerId,
      name: product.name,
      unit: product.unit,
      quantity: item.quantity,
      unitPricePaise: product.pricePaise,
      lineTotalPaise,
    });
  }

  // Calculate total using trusted MongoDB product prices
  const totalPaise = cartItems.reduce(
    (total, item) => total + item.lineTotalPaise,
    0,
  );

  if (!Number.isSafeInteger(totalPaise)) {
    await sendTextMessage(
      sender,
      "Sorry, the cart total could not be calculated safely. Please contact our team.",
    );
    return;
  }

  // Generate order summary
  const productSummary = cartItems
    .map(
      (item) =>
        `• ${item.name} × ${item.quantity} — ${formatCurrency(item.lineTotalPaise)}`,
    )
    .join("\n");

  const summaryMessage =
    `🛍️ *THE SWEET OVEN — ORDER SUMMARY*\n\n` +
    `Here's what you've selected:\n\n` +
    `${productSummary}\n\n` +
    `━━━━━━━━━━━━━━\n` +
    `*Total: ${formatCurrency(totalPaise)}*\n` +
    `━━━━━━━━━━━━━━\n\n` +
    `Please review your cart. Our team will verify availability before confirming your order. ❤️`;

  // Build the newly submitted cart.
  const newPendingOrder = {
    cartId: randomUUID(),
    items: cartItems,
    totalPaise,
    createdAt: new Date(),
  };

  // Read the existing conversation data.
  const existingPendingOrder = conversation.context?.pendingOrder;
  const currentState = conversation.currentState;

  // A replacement decision is already pending.
  // Do not overwrite either cart with a third submission.
  if (currentState === "AWAITING_CART_REPLACEMENT_DECISION") {
    await sendTextMessage(
      sender,
      "You already have a cart replacement request awaiting your decision. Please choose whether to replace your current cart or keep it. ❤️",
    );
    return;
  }

  // Check whether an existing cart is awaiting confirmation.
  const hasUnconfirmedCart =
    existingPendingOrder &&
    !existingPendingOrder.orderId &&
    [
      "AWAITING_CUSTOMER_CONFIRMATION",
      "AWAITING_PRICE_RECONFIRMATION",
      "CUSTOMER_CONFIRMED",
    ].includes(currentState);

  // Ask before replacing an existing unconfirmed cart.
  if (hasUnconfirmedCart) {
    conversation.context = {
      ...conversation.context,
      replacementOrder: newPendingOrder,
      replacementPreviousState: currentState,
    };

    conversation.currentState = "AWAITING_CART_REPLACEMENT_DECISION";
    conversation.lastMessageAt = new Date();

    await conversation.save();

    await sendInteractiveButtons(
      sender,
      "You already have an order waiting for confirmation. ❤️\n\nWould you like to replace your existing cart with this newly submitted cart?",
      [
        { id: "REPLACE_PENDING_CART", title: "Replace Cart" },
        { id: "KEEP_CURRENT_CART", title: "Keep Current" },
      ],
    );

    console.log("Cart replacement decision requested:", sender);
    return;
  }

  // No existing cart needs replacement, or the customer explicitly
  // requested modification through the MODIFY_CART journey.
  conversation.context = {
    ...conversation.context,
    pendingOrder: newPendingOrder,
  };

  // Remove any obsolete replacement data.
  delete conversation.context.replacementOrder;
  delete conversation.context.replacementPreviousState;

  conversation.currentState = "AWAITING_CUSTOMER_CONFIRMATION";
  conversation.lastMessageAt = new Date();

  await conversation.save();

  console.log("Pending cart ID:", conversation.context.pendingOrder.cartId);

  // Send summary with confirmation buttons
  await sendInteractiveButtons(sender, summaryMessage, [
    { id: "CONFIRM_ORDER", title: "Confirm Order" },
    { id: "MODIFY_CART", title: "Modify Cart" },
  ]);

  console.log("Order summary sent:", sender);
  console.log("--- CATALOGUE ORDER PROCESSED ---\n");
}

module.exports = { handleOrderMessage };
