const express = require("express");
const Review = require("../models/Review");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

/* ===============================
   CREATE REVIEW (Customer)
================================= */
const DesignRequest = require("../models/DesignRequest");

router.post("/", protect, async (req, res) => {
  try {
    const { designerId, projectId, rating, comment } = req.body;

    const review = await Review.create({
      project: projectId,
      customer: req.user.id,
      designer: designerId,
      rating,
      comment,
    });

    // ⭐ IMPORTANT: attach review to project
    await DesignRequest.findByIdAndUpdate(
      projectId,
      { review: review._id }
    );

    res.status(201).json(review);

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/* ===============================
   GET REVIEWS FOR DESIGNER
================================= */
router.get("/designer", protect, async (req, res) => {
  try {
    const reviews = await Review.find({ designer: req.user.id })
      .populate("customer", "name")
      .sort({ createdAt: -1 });

    res.json(reviews);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/* ===============================
   GET REVIEWS FOR CUSTOMER
================================= */
router.get("/customer", protect, async (req, res) => {
  try {
    const reviews = await Review.find({ customer: req.user.id })
      .populate("designer", "name")
      .sort({ createdAt: -1 });

    res.json(reviews);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/* ===============================
   ADMIN GET ALL REVIEWS
================================= */
router.get("/admin/all", async (req, res) => {
  try {
    const reviews = await Review.find()
      .populate("customer", "name")
      .populate("designer", "name")
      .sort({ createdAt: -1 });

    res.json(reviews);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;