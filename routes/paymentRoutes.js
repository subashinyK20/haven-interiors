const express = require("express");
const Payment = require("../models/Payment");
const DesignRequest = require("../models/DesignRequest");
const Notification = require("../models/Notification");
const { protect, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

/**
 * @route   POST /api/payments
 * @desc    Customer makes payment for a project
 * @access  Customer
 */


/**
 * @route   GET /api/payments
 * @desc    Admin view all payments
 * @access  Admin
 */
router.get(
  "/",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {
      const payments = await Payment.find()
        .populate("customer", "name email")
        .populate("designer", "name email")
        .populate("project")
        .sort({ createdAt: -1 });

      res.json(payments);
    } catch (error) {
      console.error("Get Payments Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

// ================= Customer Payments =================
router.get(
  "/customer",
  protect,
  authorize("customer"),
  async (req, res) => {
    try {
      const payments = await Payment.find({
        customer: req.user.id
      })
      .populate("project", "roomType")
      .populate("designer", "name")
      .sort({ createdAt: -1 });

      let totalPaid = 0;
      let pendingAmount = 0;

      payments.forEach(payment => {
        if (payment.status === "PAID") {
          totalPaid += payment.amount;
        }
        if (payment.status === "PENDING") {
          pendingAmount += payment.amount;
        }
      });

      res.json({
        totalPaid,
        pendingAmount,
        paymentHistory: payments
      });

    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.patch(
  "/pay/:id",
  protect,
  authorize("customer"),
  async (req, res) => {
    try {

      const payment = await Payment.findById(req.params.id);

      if (!payment)
        return res.status(404).json({ message: "Payment not found" });

      if (payment.customer.toString() !== req.user.id)
        return res.status(403).json({ message: "Not authorized" });

      if (payment.status === "PAID")
        return res.status(400).json({ message: "Already paid" });

      payment.status = "PAID";
      await payment.save();

      const project = await DesignRequest.findById(payment.project);
      project.status = "IN_PROGRESS";
      await project.save();

      res.json({ message: "Payment successful 🎉" });

    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

module.exports = router;
