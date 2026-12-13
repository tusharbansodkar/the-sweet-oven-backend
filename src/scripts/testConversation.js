const connectDB = require("../config/db");
const Business = require("../models/Business");
const Customer = require("../models/Customers");
const Conversation = require("../models/Conversations");

const BUSINESS_SLUG = "the-sweet-oven";
const TEST_PHONE = "910000000001";

const testConversation = async () => {
  try {
    await connectDB();

    // Find the business
    const business = await Business.findOne({
      slug: BUSINESS_SLUG,
    });

    if (!business) {
      throw new Error("Business not found.");
    }

    // Find or create a customer
    const customer = await Customer.findOneAndUpdate(
      {
        businessId: business._id,
        phoneNumber: TEST_PHONE,
      },
      {
        $setOnInsert: {
          name: "Test Customer",
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      },
    );

    console.log("Customer:", customer);

    // Find or create a conversation
    const conversation = await Conversation.findOneAndUpdate(
      {
        businessId: business._id,
        customerId: customer._id,
      },
      {
        $setOnInsert: {
          currentState: "IDLE",
          status: "active",
          context: {},
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      },
    );

    console.log("Conversation:", conversation);

    console.log("Customer and Conversation test completed!");
  } catch (error) {
    console.error("Test failed:", error.message);
  } finally {
    // await mongoose.connection.close();
  }
};

testConversation();
