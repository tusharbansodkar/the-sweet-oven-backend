const { randomUUID } = require("crypto");
const Product = require("../models/Product");
const { formatPrice } = require("../utils/formatPrice");

const sendExploreProducts = async ({
  sender,
  businessId,
  category,
  sendTextMessage,
  sendInteractiveList,
}) => {
  const filter = {
    businessId,
    isAvailable: true,
  };

  // If a category is provided, show only that category.
  // If category is null, show all available products.
  if (category) {
    filter.category = category;
  }

  const products = await Product.find(filter)
    .sort({ sortOrder: 1, name: 1 })
    .limit(10)
    .lean();

  if (products.length === 0) {
    await sendTextMessage(
      sender,
      "Sorry, there are no available products in this category right now.",
    );
    return;
  }

  const rows = products.map((product) => {
    const price = formatPrice(product.pricePaise);

    const description = `${product.description || product.unit} | ${price}`;

    return {
      id: `PRODUCT:${product._id}`,
      title: product.name.slice(0, 24),
      description: description.slice(0, 72),
    };
  });

  await sendInteractiveList(
    sender,
    "Here are our available products. Select one to see more details.",
    "View products",
    [
      {
        title: "Available Products",
        rows,
      },
    ],
  );
};

const addExploreSelectionToCart = async ({
  sender,
  conversation,
  productId,
  quantity,
  sendTextMessage,
  sendInteractiveButtons,
}) => {
  const pendingOrder = conversation.context?.pendingOrder;
  const currentState = conversation.currentState;

  // Never modify an order that has already been created.
  if (currentState === "ORDER_CREATED" || pendingOrder?.orderId) {
    await sendTextMessage(
      sender,
      "Your order has already been confirmed. ❤️ Please contact our team if you need to make any changes.",
    );
    return;
  }

  // A cart replacement decision must be resolved first.
  if (currentState === "AWAITING_CART_REPLACEMENT_DECISION") {
    await sendTextMessage(
      sender,
      "You already have a cart replacement request awaiting your decision. Please choose whether to replace your current cart or keep it. ❤️",
    );
    return;
  }

  // Only allow additions to a cart awaiting normal confirmation.
  if (pendingOrder && currentState !== "AWAITING_CUSTOMER_CONFIRMATION") {
    await sendTextMessage(
      sender,
      "Please finish reviewing or modifying your current cart before adding more products. ❤️",
    );
    return;
  }

  // Do not interfere with other pending checkout states.
  if (
    !pendingOrder &&
    [
      "AWAITING_PRICE_RECONFIRMATION",
      "CUSTOMER_CONFIRMED",
      "AWAITING_UPDATED_CART",
    ].includes(currentState)
  ) {
    await sendTextMessage(
      sender,
      "Please finish your current order process before starting another cart. ❤️",
    );
    return;
  }

  const existingItems = pendingOrder ? pendingOrder.items : [];

  // Validate the existing cart structure.
  if (
    pendingOrder &&
    (!pendingOrder.cartId ||
      !Array.isArray(existingItems) ||
      existingItems.length === 0)
  ) {
    await sendTextMessage(
      sender,
      "We couldn't read your existing cart. Please submit your cart again through our catalogue. ❤️",
    );
    return;
  }

  for (const item of existingItems) {
    if (
      !item.productId ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0
    ) {
      await sendTextMessage(
        sender,
        "We couldn't validate your existing cart. Please review it through our catalogue. ❤️",
      );
      return;
    }
  }

  // Collect existing product IDs and the newly selected product ID.
  const productIds = [
    ...new Set([
      ...existingItems.map((item) => item.productId.toString()),
      productId.toString(),
    ]),
  ];

  // Fetch all products again using trusted database information.
  const products = await Product.find({
    _id: { $in: productIds },
    businessId: conversation.businessId,
    isAvailable: true,
  })
    .select("_id retailerId name unit pricePaise")
    .lean();

  const productMap = new Map(
    products.map((product) => [product._id.toString(), product]),
  );

  // Make sure every existing product and the selected product are available.
  if (products.length !== productIds.length) {
    await sendTextMessage(
      sender,
      "Sorry, one or more products in your cart are no longer available. Please review your cart through our catalogue. ❤️",
    );
    return;
  }

  const cartItemsMap = new Map();

  // Rebuild existing cart items using current product information.
  for (const item of existingItems) {
    const id = item.productId.toString();
    const product = productMap.get(id);

    if (!Number.isSafeInteger(product.pricePaise) || product.pricePaise < 0) {
      throw new Error(`Invalid price for product: ${product.name}`);
    }

    const existingCartItem = cartItemsMap.get(id);

    const newQuantity = (existingCartItem?.quantity || 0) + item.quantity;

    if (!Number.isSafeInteger(newQuantity)) {
      throw new Error("Invalid product quantity.");
    }

    cartItemsMap.set(id, {
      productId: product._id,
      retailerId: product.retailerId,
      name: product.name,
      unit: product.unit,
      quantity: newQuantity,
      unitPricePaise: product.pricePaise,
    });
  }

  // Add the newly selected product.
  const selectedProduct = productMap.get(productId.toString());

  if (
    !Number.isSafeInteger(selectedProduct.pricePaise) ||
    selectedProduct.pricePaise < 0
  ) {
    throw new Error(`Invalid price for product: ${selectedProduct.name}`);
  }

  const selectedId = selectedProduct._id.toString();
  const existingSelectedItem = cartItemsMap.get(selectedId);

  const updatedQuantity = (existingSelectedItem?.quantity || 0) + quantity;

  if (!Number.isSafeInteger(updatedQuantity)) {
    throw new Error("Invalid product quantity.");
  }

  cartItemsMap.set(selectedId, {
    productId: selectedProduct._id,
    retailerId: selectedProduct.retailerId,
    name: selectedProduct.name,
    unit: selectedProduct.unit,
    quantity: updatedQuantity,
    unitPricePaise: selectedProduct.pricePaise,
  });

  // Calculate line totals using current database prices.
  const cartItems = [...cartItemsMap.values()].map((item) => {
    const lineTotalPaise = item.unitPricePaise * item.quantity;

    if (!Number.isSafeInteger(lineTotalPaise)) {
      throw new Error(`Invalid line total for product: ${item.name}`);
    }

    return {
      ...item,
      lineTotalPaise,
    };
  });

  const totalPaise = cartItems.reduce(
    (total, item) => total + item.lineTotalPaise,
    0,
  );

  if (!Number.isSafeInteger(totalPaise)) {
    throw new Error("Invalid cart total.");
  }

  // Check whether any existing item has received a price update.
  const hasExistingPriceChanged = existingItems.some((item) => {
    const product = productMap.get(item.productId.toString());

    return product.pricePaise !== item.unitPricePaise;
  });

  // Preserve the existing cart ID, or generate one for a new cart.
  const updatedPendingOrder = {
    cartId: pendingOrder?.cartId || randomUUID(),
    items: cartItems,
    totalPaise,
    createdAt: pendingOrder?.createdAt || new Date(),
  };

  // Save the updated cart and clear the temporary selection.
  const { exploreSelection, ...remainingContext } = conversation.context || {};

  conversation.context = {
    ...remainingContext,
    pendingOrder: updatedPendingOrder,
  };

  conversation.currentState = "AWAITING_CUSTOMER_CONFIRMATION";
  conversation.lastMessageAt = new Date();

  await conversation.save();

  // Build the updated order summary.
  const productSummary = cartItems
    .map(
      (item) =>
        `• ${item.name} × ${item.quantity} — ${formatPrice(item.lineTotalPaise)}`,
    )
    .join("\n");

  const priceUpdateMessage = hasExistingPriceChanged
    ? "\n\nWe've refreshed some product prices. Please review the updated amounts."
    : "";

  const summaryMessage =
    `🛍️ *THE SWEET OVEN — ORDER SUMMARY*\n\n` +
    `Your product has been added to your cart! ❤️\n\n` +
    `${productSummary}\n\n` +
    `━━━━━━━━━━━━━━\n` +
    `*Total: ${formatPrice(totalPaise)}*\n` +
    `━━━━━━━━━━━━━━` +
    `${priceUpdateMessage}\n\n` +
    `Would you like to add more products or confirm your order?`;

  await sendInteractiveButtons(sender, summaryMessage, [
    { id: "CONFIRM_ORDER", title: "Confirm Order" },
    { id: "MANAGE_CART", title: "Manage Cart" },
    { id: "MODIFY_CART", title: "Modify Cart" },
  ]);

  console.log("Explore product added to pending cart:", {
    cartId: updatedPendingOrder.cartId,
    productId: selectedProduct._id,
    quantity,
    totalPaise,
  });
};

module.exports = { sendExploreProducts, addExploreSelectionToCart };
