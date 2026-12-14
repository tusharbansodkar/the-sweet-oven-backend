const express = require("express");
const router = express.Router();

const { razorpayCallback } = require("../controllers/paymentController");

router.get("/razorpay/callback", razorpayCallback);

module.exports = router;
