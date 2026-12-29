const BusinessMembership = require("../models/BusinessMembership");
const connectDB = require("../config/db");

const createBusinessMembership = async () => {
  try {
    await connectDB();

    const owner = await BusinessMembership.create({
      userId: "6b2b5353a1c5a70b0bbe7e10",
      businessId: "6b09b696ea1dd522cdf60e05",
      role: "owner",
      status: "active",
    });

    console.log("Owner created");

    const manager = await BusinessMembership.create({
      userId: "6b2bf908f62e57d1d43f2f9b",
      businessId: "6b09b696ea1dd522cdf60e05",
      role: "manager",
    });

    console.log("manager created");

    const staff = await BusinessMembership.create({
      userId: "6b2bf935b839c97aa0d3cdb1",
      businessId: "6b09b696ea1dd522cdf60e05",
      role: "manager",
    });

    console.log("staff created");
  } catch (error) {
    console.log(error);
  }
};

createBusinessMembership();
