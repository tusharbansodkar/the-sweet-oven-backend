const { updateOrderStatus } = require("../services/orderService");

async function updateOrderStatusController(req, res) {
  try {
    const { orderId } = req.params;
    const { status } = req.body;

    // Validate incoming status
    if (typeof status !== "string" || !status.trim()) {
      return res.status(400).json({
        success: false,
        message: "A valid order status is required.",
      });
    }

    // Temporary business identification.
    // We'll replace this with authenticated user context.
    const { businessId } = req.body;

    if (!businessId) {
      return res.status(400).json({
        success: false,
        message: "Business ID is required.",
      });
    }

    const updatedOrder = await updateOrderStatus({
      orderId,
      businessId,
      newStatus: status,
    });

    return res.status(200).json({
      success: true,
      message: "Order status updated successfully.",
      data: updatedOrder,
    });
  } catch (error) {
    console.error("Order status update failed:", error);

    if (error.message === "Order not found.") {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }

    if (error.message.startsWith("Cannot change order status")) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    if (error.message.includes("changed by another request")) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Something went wrong while updating the order.",
    });
  }
}

module.exports = {
  updateOrderStatusController,
};
