require("dotenv").config();
const connectDB = require("./config/db");
const express = require("express");
const orderRoutes = require("./routes/orderRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const authRoutes = require("./routes/authRoutes");

const {
  verifyWebhook,
  receiveWebhook,
} = require("./controllers/webhookController");

const { razorpayWebhook } = require("./controllers/paymentController");

const app = express();

// Razorpay webhook must receive the original raw request body.
// Register this BEFORE express.json().
app.post(
  "/api/payments/razorpay/webhook",
  express.raw({ type: "application/json" }),
  razorpayWebhook,
);

app.use(express.json());

const PORT = process.env.PORT || 5000;

// Whatsapp Webhook routes
app.get("/webhook", verifyWebhook);
app.post("/webhook", receiveWebhook);

app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);

app.use("/api/auth", authRoutes);

function startServer() {
  connectDB().then(() => {
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  });
}

startServer();
