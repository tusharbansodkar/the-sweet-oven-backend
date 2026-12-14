require("dotenv").config();
const connectDB = require("./config/db");
const express = require("express");
const orderRoutes = require("./routes/orderRoutes");
const paymentRoutes = require("./routes/paymentRoutes");

const {
  verifyWebhook,
  receiveWebhook,
} = require("./controllers/webhookController");

const app = express();

app.use(express.json());

const PORT = process.env.PORT || 5000;

// Webhook routes
app.get("/webhook", verifyWebhook);
app.post("/webhook", receiveWebhook);
app.get("/", (req, res) => {
  res.send("Welcome to the Order Management API");
});
app.use("/api/orders", orderRoutes);

app.use("/api/payments", paymentRoutes);

function startServer() {
  connectDB().then(() => {
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  });
}

startServer();
