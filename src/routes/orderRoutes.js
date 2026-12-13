const express = require("express");

const {
  updateOrderStatusController,
} = require("../controllers/orderController");

const router = express.Router();

router.patch("/:orderId/status", updateOrderStatusController);

module.exports = router;
