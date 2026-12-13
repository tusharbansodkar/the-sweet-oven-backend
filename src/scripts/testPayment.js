require("dotenv").config();

const mongoose = require("mongoose");

const connectDB = require("../config/db");
const Business = require("../models/Business");
const Customer = require("../models/Customers");
const Order = require("../models/Orders");
const Payment = require("../models/Payment");

const BUSINESS_SLUG = "the-sweet-oven";
const TEST_PHONE = "910000000001";

const testPayment = async () => {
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
      throw new Error("Customer not found.");
    }

    // 3. Find an existing order
    const order = await Order.findOne({
      businessId: business._id,
      customerId: customer._id,
    }).sort({ createdAt: -1 });

    if (!order) {
      throw new Error("Order not found.");
    }

    // 4. Create payment
    const payment = await Payment.create({
      businessId: business._id,
      orderId: order._id,
      customerId: customer._id,

      amountPaise: order.totalPaise,
      currency: order.currency,

      method: "upi",
      status: "pending",
    });

    console.log("Payment created successfully!");
    console.log("Payment ID:", payment._id);
    console.log("Order ID:", payment.orderId);
    console.log("Customer ID:", payment.customerId);
    console.log("Business ID:", payment.businessId);
    console.log("Amount:", payment.amountPaise / 100);
    console.log("Status:", payment.status);

    // 5. Verify relationship using populate
    const populatedPayment = await Payment.findById(payment._id)
      .populate("orderId")
      .populate("customerId")
      .populate("businessId");

    console.log("\nPopulated payment:");
    console.log("Order total:", populatedPayment.orderId.totalPaise / 100);
    console.log("Customer name:", populatedPayment.customerId.name);
    console.log("Business name:", populatedPayment.businessId.name);
  } catch (error) {
    console.error("Payment test failed:", error.message);
  } finally {
    await mongoose.connection.close();
  }
};

testPayment();
