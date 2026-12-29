const User = require("../models/User");
const connectDB = require("../config/db");

const createUser = async () => {
  try {
    await connectDB();

    const user = await User.create({
      name: "John Doe",
      email: "john@example.com",
      password: "Indore@123",
    });

    console.log("user created successfully", user);
    process.exit(0);
  } catch (error) {
    console.log("user creation failed", error);
    process.exit(1);
  }
};

const getUser = async function () {
  try {
    await connectDB();
    const user = await User.findOne({ email: "tushar@example.com" }).select(
      "+password",
    );

    console.log(user);
  } catch (error) {
    console.log(error);
  }
};

const verifyPassword = async function () {
  try {
    await connectDB();

    const user = await User.findOne({ email: "tushar@example.com" }).select(
      "+password",
    );

    if (!user) {
      console.log("user not find");
      return;
    }

    const isMatch = await user.verifyPassword("Indore@123");

    console.log(JSON.stringify(user));

    console.log(isMatch);

    return;
  } catch (error) {
    console.log(error);
  }
};

createUser();

// getUser();

// verifyPassword();
