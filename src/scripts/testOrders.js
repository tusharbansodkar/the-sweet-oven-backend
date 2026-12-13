require("dotenv").config();

const mongoose = require("mongoose");

const connectDB = require("../config/db");
const Business = require("../models/Business");
const Customer = require("../models/Customers");
const Conversation = require("../models/Conversations");
const Product = require("../models/Product");
const Order = require("../models/Orders");

const BUSINESS_SLUG = "the-sweet-oven";
const TEST_PHONE = "910000000001";

const testOrder = async () => {
  try {
    await connectDB();

    // 1. Find business
    const business = await Business.findOne({
      slug: BUSINESS_SLUG,
    });

    if (!business) {
      throw new Error("Business not found.");
    }

    // 2. Find customer
    const customer = await Customer.findOne({
      businessId: business._id,
      phoneNumber: TEST_PHONE,
    });

    if (!customer) {
      throw new Error("Test customer not found.");
    }

    // 3. Find conversation
    const conversation = await Conversation.findOne({
      businessId: business._id,
      customerId: customer._id,
    });

    if (!conversation) {
      throw new Error("Conversation not found.");
    }

    // 4. Find product
    const product = await Product.findOne({
      businessId: business._id,
      retailerId: "CHOCO_TRUFFLE_500G",
      isAvailable: true,
    });

    if (!product) {
      throw new Error("Test product not found or unavailable.");
    }

    // 5. Calculate order amounts
    const quantity = 2;

    const subtotalPaise = product.pricePaise * quantity;
    const deliveryFeePaise = 0;
    const discountPaise = 0;

    const totalPaise = subtotalPaise + deliveryFeePaise - discountPaise;

    // 6. Create order
    const order = await Order.create({
      businessId: business._id,
      customerId: customer._id,
      conversationId: conversation._id,

      items: [
        {
          productId: product._id,
          retailerId: product.retailerId,
          productName: product.name,
          unit: product.unit,
          quantity,
          unitPricePaise: product.pricePaise,
          lineTotalPaise: product.pricePaise * quantity,
        },
      ],

      subtotalPaise,
      deliveryFeePaise,
      discountPaise,
      totalPaise,

      currency: business.currency,

      fulfilmentType: "pickup",
    });

    console.log("Order created successfully!");
    console.log("Order ID:", order._id);
    console.log("Customer ID:", order.customerId);
    console.log("Business ID:", order.businessId);
    console.log("Product:", order.items[0].productName);
    console.log("Quantity:", order.items[0].quantity);
    console.log("Total:", order.totalPaise / 100);
  } catch (error) {
    console.error("Order test failed:", error.message);
  } finally {
    await mongoose.connection.close();
  }
};

testOrder();
