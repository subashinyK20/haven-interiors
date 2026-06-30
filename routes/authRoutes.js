const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Notification = require("../models/Notification");
const router = express.Router();

/**
 * @route   POST /api/auth/register
 * @desc    Register customer or designer
 * @access  Public
 */
router.post("/register", async (req, res) => {
  try {
    const { name, email, password, role } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: "Email already exists" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
      name,
      email,
      passwordHash: hashedPassword,
      role: role === "designer" ? "designer" : "customer",
      isVerified: role === "customer", // designers need admin approval
    });

    // 🔔 Notify Admin if Designer Registers
if (user.role === "designer") {

  const io = req.app.get("io");
  const admins = await User.find({ role: "admin" });

  for (let admin of admins) {

    const notification = await Notification.create({
      user: admin._id,
      title: "New Designer Registration",
      message: `
Designer Name: ${user.name}
Email: ${user.email}
Status: Pending Verification
      `,
      type: "user",
      isRead: false
    });

    io.to(admin._id.toString()).emit("newNotification", notification);
  }
}

    res.status(201).json({
      message: "Registration successful",
      userId: user._id,
    });
  } catch (error) {
    console.error("Register Error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

/**
 * @route   POST /api/auth/login
 * @desc    Login user & return JWT
 * @access  Public
 */
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email });
    
    if (!user) {
      return res.status(400).json({ message: "Invalid email or password" });
    }
    if (user.isBlocked) {
  return res.status(403).json({
    message: "Your account has been blocked by admin"
  });
}
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid email or password" });
    }

    if (user.role === "designer" && !user.isVerified) {
      return res.status(403).json({
        message: "Designer account not verified by admin",
      });
    }

    const token = jwt.sign(
      { id: user._id, role: user.role, name: user.name },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({
      message: "Login successful",
      token,
      role: user.role,
      name: user.name,
    });
  } catch (error) {
    console.error("Login Error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
