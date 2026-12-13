require("dotenv").config();

const connectDB = require("../config/db");
const Business = require("../models/Business");

const createBusiness = async () => {
  try {
    await connectDB();

    const business = await Business.create({
      name: "The Sweet Oven",
      slug: "the-sweet-oven",
      whatsappPhoneNumber: "+919479989254",
      whatsappPhoneNumberId: "1452604587934504",
      currency: "INR",
      address: {
        city: "Indore",
        state: "Madhya Pradesh",
        postalCode: "452010",
        country: "India",
      },
      paymentSettings: {
        upiId: null,
        upiQrImageUrl: null,
      },
    });

    console.log("Business created successfully:");
    console.log(business);

    process.exit(0);
  } catch (error) {
    console.error("Business creation failed:", error.message);
    process.exit(1);
  }
};

createBusiness();
