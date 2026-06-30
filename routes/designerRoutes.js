const express = require("express");
const DesignRequest = require("../models/DesignRequest");
const Notification = require("../models/Notification");
const { protect, authorize } = require("../middleware/authMiddleware");
const Payment = require("../models/Payment"); 
const Withdrawal = require("../models/Withdrawal");
const Portfolio = require("../models/Portfolio");
const multer = require("multer");

const router = express.Router();

/**
 * @route   GET /api/designer/requests
 * @desc    View assigned design requests
 * @access  Designer
 */
router.get(
  "/requests",
  protect,
  authorize("designer"),
  async (req, res) => {
    try {

     const requests = await DesignRequest.find({
  $or: [
    { assignedDesigner: req.user.id }, // ✅ direct request
    { assignedDesigner: null }         // ✅ general request
  ]
})
.populate("customer", "name email profileImage")
.populate("reviews")
.sort({ createdAt: -1 });

      res.json(requests);

    } catch (error) {
      console.error("Designer Requests Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);
/**
 * @route   PATCH /api/designer/requests/:id/status
 * @desc    Update project status
 * @access  Designer
 */
router.patch(
  "/requests/:id/status",
  protect,
  authorize("designer"),
  async (req, res) => {
    try {
      const { status } = req.body;

      const allowedStatus = [
        "PROPOSAL_SUBMITTED",
        "IN_PROGRESS",
        "COMPLETED",
      ];

      if (!allowedStatus.includes(status)) {
        return res.status(400).json({ message: "Invalid status update" });
      }

      const request = await DesignRequest.findOneAndUpdate(
        { _id: req.params.id, assignedDesigner: req.user.id },
        { status },
        { new: true }
      );

      if (!request) {
        return res.status(404).json({ message: "Request not found" });
      }

     const io = req.app.get("io");
io.to(request.assignedDesigner.toString()).emit("projectStatusUpdated", {
  projectId: request._id,
  status: request.status
});
let readableStatus = "";

if (status === "PROPOSAL_SUBMITTED") {
  readableStatus = "Designer has submitted the proposal.";
} 
else if (status === "IN_PROGRESS") {
  readableStatus = "Your project work has started.";
} 
else if (status === "COMPLETED") {
  readableStatus = "Your project has been completed successfully.";
}

const notification = await Notification.create({
  user: request.customer,
  title: "Project Update",
  message: readableStatus,
  type: "project",
  isRead: false
});


io.to(request.customer.toString()).emit("newNotification", notification);

      res.json({
        message: "Project status updated",
        request,
      });
    } catch (error) {
      console.error("Update Status Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.patch(
  "/requests/:id/quotation",
  protect,
  authorize("designer"),
  async (req, res) => {
    try {

      const { quotationScope, quotationAmount, quotationDays } = req.body;

      const request = await DesignRequest.findById(req.params.id);

      if (!request) {
        return res.status(404).json({ message: "Request not found" });
      }

      const alreadyQuoted = request.quotations.find(
        q => q.designer.toString() === req.user.id
      );

      if (alreadyQuoted) {
        return res.status(400).json({
          message: "You already submitted quotation"
        });
      }

     request.quotations.push({
  designer: req.user.id,
  scope: quotationScope,
  amount: quotationAmount,
  days: quotationDays,
  submittedAt: new Date()
});

request.status = "PROPOSAL_SUBMITTED";

await request.save();

      const io = req.app.get("io");

const notification = await Notification.create({
  user: request.customer,
  title: "New Quotation Received",
  message: "A designer has submitted quotation for your project",
  type: "project",
  isRead: false
});

io.to(request.customer.toString()).emit("newNotification", notification);

      res.json({ message: "Quotation submitted successfully" });

    } catch (error) {
      console.error("Quotation Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.get(
  "/all",
  protect,
  async (req, res) => {
    try {
      const designers = await require("../models/User")
        .find({ role: "designer" })
        .select("name email profileImage");

      res.json(designers);
    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

/**
 * @route   GET /api/designer/dashboard
 * @desc    Get dashboard stats
 * @access  Designer
 */
router.get(
  "/dashboard",
  protect,
  authorize("designer"),
  async (req, res) => {
    try {
      const designerId = req.user.id;

      const totalRequests = await DesignRequest.countDocuments({
        assignedDesigner: designerId,
      });

      const pendingQuotes = await DesignRequest.countDocuments({
        assignedDesigner: designerId,
        status: "REQUEST_CREATED",
      });

      const completedProjects = await DesignRequest.find({
        assignedDesigner: designerId,
        status: "COMPLETED",
      });

      const payments = await Payment.find({
  designer: designerId,
  status: "PAID"
});

let totalEarnings = payments.reduce(
  (sum, payment) => sum + payment.amount,
  0
);

      res.json({
        activeProjects: totalRequests,
        pendingQuotes: pendingQuotes,
        totalEarnings: totalEarnings
      });

    } catch (error) {
      console.error("Dashboard Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

/**
 * @route   GET /api/designer/messages
 * @desc    Get recent notifications/messages for designer
 * @access  Designer
 */
router.get(
  "/messages",
  protect,
  authorize("designer"),
  async (req, res) => {
    try {
      const messages = await Notification.find({
        user: req.user.id
      })
      .sort({ createdAt: -1 })
      .limit(5);

      res.json(messages);

    } catch (error) {
      console.error("Designer Messages Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

/**
 * @route   GET /api/designer/project/:id
 * @desc    Get single project workflow details
 * @access  Designer
 */
router.get(
  "/project/:id",
  protect,
  authorize("designer"),
  async (req, res) => {
    try {
      const project = await DesignRequest.findOne({
        _id: req.params.id,
        assignedDesigner: req.user.id
      }).populate("customer", "name email");

      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      res.json(project);

    } catch (error) {
      console.error("Project Fetch Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);



// ================= Designer Payments =================
router.get(
  "/payments",
  protect,
  authorize("designer"),
  async (req, res) => {

    const payments = await Payment.find({
      designer: req.user.id
    })
    .populate({
      path: "project",
      select: "roomType projectName status"
    })
    .populate({
      path: "customer",
      select: "name"
    })
    .sort({ createdAt: -1 });

    const totalEarnings = payments
      .filter(p => p.status === "PAID")
      .reduce((sum, p) => sum + p.amount, 0);

      // Get total approved withdrawals
const withdrawnAgg = await Withdrawal.aggregate([
  {
    $match: {
      designer: req.user._id,
      status: "APPROVED"
    }
  },
  {
    $group: {
      _id: null,
      total: { $sum: "$amount" }
    }
  }
]);

const totalWithdrawn =
  withdrawnAgg.length > 0 ? withdrawnAgg[0].total : 0;

const availableBalance = totalEarnings - totalWithdrawn;

    const pendingPayments = payments
      .filter(p => p.status === "PENDING")
      .reduce((sum, p) => sum + p.amount, 0);

    res.json({
  totalEarnings: availableBalance,
  pendingPayments,
  paymentHistory: payments,
  totalWithdrawn
});
  }
);

router.post(
  "/withdraw",
  protect,
  authorize("designer"),
  async (req, res) => {
    try {

      const { amount } = req.body;

      const payments = await Payment.find({
        designer: req.user.id,
        status: "PAID"
      });

      const totalEarnings = payments.reduce(
        (sum, p) => sum + p.amount,
        0
      );

      // Calculate approved withdrawals
const withdrawnAgg = await Withdrawal.aggregate([
  {
    $match: {
      designer: req.user._id,
      status: "APPROVED"
    }
  },
  {
    $group: {
      _id: null,
      total: { $sum: "$amount" }
    }
  }
]);

const totalWithdrawn =
  withdrawnAgg.length > 0 ? withdrawnAgg[0].total : 0;

const availableBalance = totalEarnings - totalWithdrawn;

if (amount > availableBalance) {
  return res.status(400).json({
    message: "Insufficient balance"
  });
}

      const withdrawal = await Withdrawal.create({
        designer: req.user.id,
        amount
      });

      res.json({
        message: "Withdrawal request submitted",
        withdrawal
      });

    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads/");
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + "-" + file.originalname);
  }
});

const upload = multer({ storage });

// ================= Portfolio =================

// Add Portfolio
router.post(
  "/portfolio",
  protect,
  authorize("designer"),
  upload.single("image"),
  async (req, res) => {
    try {

      const portfolio = await Portfolio.create({
        designer: req.user.id,
        projectName: req.body.projectName,
        description: req.body.description,
        image: req.file.filename
      });

      res.json(portfolio);

    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

// Get Designer Portfolio
router.get(
  "/portfolio",
  protect,
  authorize("designer"),
  async (req, res) => {
    try {
      const works = await Portfolio.find({
        designer: req.user.id
      }).sort({ createdAt: -1 });

      res.json(works);

    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.get("/all-with-portfolio", async (req, res) => {
  try {
    const User = require("../models/User");
    const Portfolio = require("../models/Portfolio");

    const designers = await User.find({ role: "designer" })
      .select("name profileImage bio");

    const result = [];

    for (let d of designers) {
      const works = await Portfolio.find({ designer: d._id }).limit(4);

      result.push({
        _id: d._id,
        name: d.name,
        profileImage: d.profileImage,
        bio: d.bio,
        portfolio: works
      });
    }

    res.json(result);

  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
});

router.get("/portfolio/:designerId", async (req, res) => {
  try {
    const works = await Portfolio.find({
      designer: req.params.designerId
    }).sort({ createdAt: -1 });

    res.json(works);

  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// ================= Designer Profile =================

// Get logged-in designer profile
router.get(
  "/profile",
  protect,
  authorize("designer"),
  async (req, res) => {
    try {
      const user = await require("../models/User")
        .findById(req.user.id)
        .select("-passwordHash");

      res.json(user);
    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

// Update designer profile
router.put(
  "/profile",
  protect,
  authorize("designer"),
  async (req, res) => {
    try {
      const { phone, portfolioLink, bio } = req.body;

      const user = await require("../models/User").findById(req.user.id);

      user.phone = phone;
      user.portfolioLink = portfolioLink;
      user.bio = bio;

      await user.save();

      res.json({ message: "Profile updated successfully" });

    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

// ================= Update Profile Image =================

router.put(
  "/profile/image",
  protect,
  authorize("designer"),
  upload.single("image"),
  async (req, res) => {
    try {
      const user = await require("../models/User").findById(req.user.id);

      user.profileImage = req.file.filename;
      await user.save();

      res.json({
        message: "Profile image updated",
        image: req.file.filename
      });

    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

// ================= DESIGNER EARNINGS =================
router.get(
  "/earnings",
  protect,
  authorize("designer"),
  async (req, res) => {
    try {

      const mongoose = require("mongoose");
const designerId = new mongoose.Types.ObjectId(req.user.id);

      // Total PAID payments
      const earningsAgg = await Payment.aggregate([
        {
          $match: {
            designer: designerId,
            status: "PAID"
          }
        },
        {
          $group: {
            _id: null,
            total: { $sum: "$amount" }
          }
        }
      ]);

      const totalEarnings =
        earningsAgg.length > 0 ? earningsAgg[0].total : 0;

      // Total APPROVED withdrawals
      const withdrawnAgg = await Withdrawal.aggregate([
        {
          $match: {
            designer: designerId,
            status: "APPROVED"
          }
        },
        {
          $group: {
            _id: null,
            total: { $sum: "$amount" }
          }
        }
      ]);

      const totalWithdrawn =
        withdrawnAgg.length > 0 ? withdrawnAgg[0].total : 0;

      const availableBalance = totalEarnings - totalWithdrawn;

      const withdrawals = await Withdrawal.find({ designer: designerId })
        .sort({ createdAt: -1 });

      res.json({
        totalEarnings,
        totalWithdrawn,
        availableBalance,
        withdrawals
      });

    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

module.exports = router;
