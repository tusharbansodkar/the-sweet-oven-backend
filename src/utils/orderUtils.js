const Order = require("../models/Order");
const Business = require("../models/Business");
const Product = require("../models/Product");

const createOrGetOrder = async (conversation) => {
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
};

const revalidatePendingOrder = async (conversation) => {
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
};

module.exports = { createOrGetOrder, revalidatePendingOrder };
