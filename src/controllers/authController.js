const User = require("../models/User");

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const registerUser = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    // Validate that all fields are provided as string.
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({
        message: "Please provide valid input for all required fields.",
      });
    }

    // Trim input values
    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPassword = password.trim();

    // Check for empty values
    if (!normalizedName || !normalizedEmail || !normalizedPassword) {
      return res
        .status(400)
        .json({ message: "Please provide all required fields." });
    }

    // Validate email format
    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({ message: "Provide valid email." });
    }

    // Check if user already exists
    const userExists = await User.findOne({ email });

    if (userExists) {
      return res.status(400).json({ message: "User already exists." });
    }

    const user = await User.create({
      name: normalizedName,
      email: normalizedEmail,
      password: normalizedPassword,
    });

    return res.status(201).json({
      message: "User created successfully.",
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "User already exists." });
    }

    console.error("Registration error", error);
    return res.status(500).json({ message: "Server error." });
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate that all fields are provided as string.
    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({
        message: "Please provide valid input for all required fields.",
      });
    }

    // Trim email value
    const normalizedEmail = email.trim().toLowerCase();

    // Check for empty values
    if (!normalizedEmail || !password) {
      return res
        .status(400)
        .json({ message: "Please provide all required fields." });
    }

    // Validate email format
    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({ message: "Provide valid email." });
    }

    const user = await User.findOne({
      email: normalizedEmail,
    }).select("+password");

    if (!user) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    if (user.status === "inactive") {
      return res.status(403).json({ message: "Account inactive." });
    }

    // Verify Password
    const isMatch = await user.verifyPassword(password);

    if (!isMatch) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    res.status(200).json({
      message: "Login successful.",
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Login error", error);
    res.status(500).json({ message: "Server error." });
  }
};

module.exports = { registerUser, login };
