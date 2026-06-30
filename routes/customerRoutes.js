const express = require("express");
const DesignRequest = require("../models/DesignRequest");
const Notification = require("../models/Notification");
const User = require("../models/User");
const Payment = require("../models/Payment");
const { protect, authorize } = require("../middleware/authMiddleware");
  const multer = require("multer");
const path = require("path");
const router = express.Router();


const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads/");
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + path.extname(file.originalname));
  }
});

const upload = multer({ storage });
/**
 * @route   POST /api/customer/requests
 * @desc    Create new design request
 * @access  Customer
 */
router.post(
  "/requests",
  protect,
  authorize("customer"),
  upload.array("referenceImages", 5),
  async (req, res) => {
    try {
      const { roomType, budget, description, stylePreference } = req.body;

const imagePaths = req.files
  ? req.files.map(file => file.filename)
  : [];

      if (!roomType || !budget || !description) {
        return res.status(400).json({ message: "Required fields missing" });
      }

      const request = await DesignRequest.create({
  customer: req.user.id,
roomType,
budget,
description,
stylePreference,
assignedDesigner: req.body.designerId || null, // ⭐ ADD THIS
referenceImages: imagePaths,
status: "REQUEST_CREATED"
});

     const { designerId } = req.body;
const io = req.app.get("io");

if (designerId) {
  // 🔥 ONLY SELECTED DESIGNER
  const notification = await Notification.create({
    user: designerId,
    title: "New Direct Request",
    message: `You received a direct request: ${roomType}`,
    type: "project",
  });

  io.to(designerId.toString()).emit("newNotification", notification);

} else {
  // 🔥 ALL DESIGNERS
  const designers = await User.find({ role: "designer" });

  for (let designer of designers) {
    const notification = await Notification.create({
      user: designer._id,
      title: "New Design Request",
      message: `New project request: ${roomType}`,
      type: "project",
    });

    io.to(designer._id.toString()).emit("newNotification", notification);
  }
}

      res.status(201).json({
        message: "Design request created successfully",
        request,
      });
    } catch (error) {
      console.error("Create Request Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

/**
 * @route   GET /api/customer/requests
 * @desc    View own design requests
 * @access  Customer
 */
router.get(
  "/requests",
  protect,
  authorize("customer"),
  async (req, res) => {
    try {
      const requests = await DesignRequest.find({
  customer: req.user.id
})
.populate("assignedDesigner", "name email")
.populate("quotations.designer", "name email")  // 🔥 ADD THIS LINE
.sort({ createdAt: -1 });

const formattedRequests = requests.map(reqItem => {

  let payableAmount = 0;

  if (reqItem.assignedDesigner) {

    const selectedQuote = reqItem.quotations.find(
      q =>
        q.designer &&
        q.designer._id &&
        q.designer._id.toString() ===
        reqItem.assignedDesigner._id.toString()
    );

    if (selectedQuote) {
      payableAmount = selectedQuote.amount;
    }
  }

  return {
    ...reqItem._doc,
    payableAmount
  };
});

res.json(formattedRequests);
    } catch (error) {
      console.error("Get Customer Requests Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);
/**
 * @route   PATCH /api/customer/requests/:id/assign
 * @desc    Customer chooses designer
 * @access  Customer
 */
/**
 * @route   PATCH /api/customer/requests/:id/assign
 * @desc    Customer selects designer
 * @access  Customer
 */
router.patch(
  "/requests/:id/assign",
  protect,
  authorize("customer"),
  async (req, res) => {
    try {

      const { designerId } = req.body;
      if (!designerId) {
  return res.status(400).json({ message: "Designer ID missing" });
}
      const request = await DesignRequest.findOne({
        _id: req.params.id,
        customer: req.user.id
      }).populate("customer", "name email");

      if (!request) {
        return res.status(404).json({ message: "Request not found" });
      }

      // Update request
      request.assignedDesigner = designerId;
      request.status = "PENDING_PAYMENT";

      await request.save();
      const selectedQuote = request.quotations.find(
  q => q.designer.toString() === designerId
);

if (selectedQuote) {
  await require("../models/Payment").create({
    project: request._id,
    customer: req.user.id,
    designer: designerId,
    amount: selectedQuote.amount,
    status: "PENDING"
  });
}

      /* ========================= */
      /* 1️⃣ Notify Designer       */
      /* ========================= */

     const io = req.app.get("io");

const notification = await Notification.create({
  user: designerId,
  title: "Project Assigned to You",
  message: `
Customer: ${req.user.name}
Room: ${request.roomType}
Budget: ₹${request.budget}
Description: ${request.description}
  `,
  type: "project",
  isRead: false
});

io.to(designerId.toString()).emit("newNotification", notification);

     /* ========================= */
/* 2️⃣ Notify Admin(s)       */
/* ========================= */

const selectedDesigner = await User.findById(designerId);
const admins = await User.find({ role: "admin" });

for (let admin of admins) {

  const adminNotification = await Notification.create({
    user: admin._id,
    title: "Designer Assigned to Customer",
    message: `
Customer: ${request.customer.name}
Designer: ${selectedDesigner.name}
Room: ${request.roomType}
Budget: ₹${request.budget}
Status: DESIGNER_ASSIGNED
    `,
    type: "user",
    isRead: false
  });

  io.to(admin._id.toString()).emit("newNotification", adminNotification);
}

      res.json({ message: "Designer assigned and notified successfully" });

    } catch (error) {
      console.error("Assign Designer Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

/* ===================================== */
/* GET CUSTOMER DASHBOARD STATS          */
/* ===================================== */

router.get(
  "/dashboard",
  protect,
  authorize("customer"),
  async (req, res) => {
    try {

      // Active Projects
      const activeProjects = await DesignRequest.countDocuments({
        customer: req.user.id,
        status: { $in: ["DESIGNER_ASSIGNED", "IN_PROGRESS"] }
      });

      // Pending Requests
      const pendingRequests = await DesignRequest.countDocuments({
        customer: req.user.id,
        status: { $in: ["REQUEST_CREATED", "PROPOSAL_SUBMITTED"] }
      });

      // Payments Due
      const payments = await Payment.find({
        customer: req.user.id,
        status: "PENDING"
      });

      const paymentsDue = payments.reduce(
        (total, payment) => total + payment.amount,
        0
      );

      res.json({
        activeProjects,
        pendingRequests,
        paymentsDue
      });

    } catch (error) {
      console.error("Dashboard Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

/* ===================================== */
/* GET CUSTOMER RECENT UPDATES           */
/* ===================================== */

router.get(
  "/updates",
  protect,
  authorize("customer"),
  async (req, res) => {
    try {

      const notifications = await Notification.find({
        user: req.user.id
      })
      .sort({ createdAt: -1 })
      .limit(5);

      const formatted = notifications.map(n => ({
        title: n.title,
        status: n.type,
        by: "System",
        time: new Date(n.createdAt).toLocaleString()
      }));

      res.json(formatted);

    } catch (error) {
      console.error("Updates Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

/* ===================================== */
/* GET CUSTOMER PROFILE                  */
/* ===================================== */
router.get(
  "/profile",
  protect,
  authorize("customer"),
  async (req, res) => {
    try {
      const user = await User.findById(req.user.id).select("-passwordHash");
      res.json(user);
    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

/* ===================================== */
/* UPDATE CUSTOMER PROFILE               */
/* ===================================== */
router.put(
  "/profile",
  protect,
  authorize("customer"),
  upload.single("profileImage"),
  async (req, res) => {
    try {
      const { name, email, phone, dob, address } = req.body;

      const user = await User.findById(req.user.id);

      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      user.name = name || user.name;
      user.email = email || user.email;
      user.phone = phone || user.phone;
      user.dob = dob || user.dob;
      user.address = address || user.address;

      if (req.file) {
        user.profileImage = req.file.filename;
      }

      const updatedUser = await user.save();

      res.json(updatedUser);

    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Server error" });
    }
  }
);


module.exports = router;
