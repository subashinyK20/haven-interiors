const express = require("express");
const Message = require("../models/Message");
const DesignRequest = require("../models/DesignRequest");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

/**
 * @route   POST /api/messages
 * @desc    Send message
 */
router.post("/", protect, async (req, res) => {
  try {

    const { text, receiverId } = req.body;

    if (!text || !receiverId) {
      return res.status(400).json({ message: "Missing fields" });
    }

    const message = await Message.create({
      sender: req.user.id,
      receiver: receiverId,
      text,
      project: null
    });
    const io = req.app.get("io");

// Send message to receiver instantly
io.to(receiverId).emit("newMessage", message);

// Also send back to sender
io.to(req.user.id).emit("newMessage", message);
    res.status(201).json(message);

  } catch (error) {
    console.error("Message Error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

/**
 * @route   GET /api/messages/:projectId
 * @desc    Get project messages
 */
router.get("/:userId", protect, async (req, res) => {
  try {

    const messages = await Message.find({
      $or: [
        { sender: req.user.id, receiver: req.params.userId },
        { sender: req.params.userId, receiver: req.user.id }
      ]
    })
    .populate("sender", "name role")
    .sort({ createdAt: 1 });

    res.json(messages);

  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;