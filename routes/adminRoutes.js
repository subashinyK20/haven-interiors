const express = require("express");
const User = require("../models/User");
const DesignRequest = require("../models/DesignRequest");
const Notification = require("../models/Notification");
const { protect, authorize } = require("../middleware/authMiddleware");
const Payment = require("../models/Payment");
const Withdrawal = require("../models/Withdrawal");
const Review = require("../models/Review");

const router = express.Router();

/**
 * @route   GET /api/admin/users
 * @desc    Get all users
 * @access  Admin
 */
router.get(
  "/users",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {
      const users = await User.find().select("-passwordHash");
      res.json(users);
    } catch (error) {
      console.error("Admin Users Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

/**
 * @route   PATCH /api/admin/users/:id/verify
 * @desc    Verify or reject designer
 * @access  Admin
 */
router.patch(
  "/users/:id/verify",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {
      const { isVerified } = req.body;

      const user = await User.findByIdAndUpdate(
        req.params.id,
        { isVerified },
        { new: true }
      );

      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      await Notification.create({
        user: user._id,
        title: "Verification Update",
        message: isVerified
          ? "Your account has been approved by admin."
          : "Your account verification was rejected.",
        type: "system",
      });

      res.json({
        message: "User verification updated",
        user,
      });
    } catch (error) {
      console.error("Verify User Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

/**
 * @route   PATCH /api/admin/requests/:id/assign
 * @desc    Assign designer to request
 * @access  Admin
 */
router.patch(
  "/requests/:id/assign",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {
      const { designerId } = req.body;

      const request = await DesignRequest.findByIdAndUpdate(
        req.params.id,
        {
          assignedDesigner: designerId,
          status: "DESIGNER_ASSIGNED",
        },
        { new: true }
      );

      if (!request) {
        return res.status(404).json({ message: "Design request not found" });
      }

      const io = req.app.get("io");

const notification = await Notification.create({
  user: designerId,
  title: "New Project Assigned",
  message: "You have been assigned a new project.",
  type: "project",
});

io.to(designerId.toString()).emit("newNotification", notification);

      res.json({
        message: "Designer assigned successfully",
        request,
      });
    } catch (error) {
      console.error("Assign Designer Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);
router.patch(
  "/assign-designer/:id",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {
      const { designerId } = req.body;

      const project = await DesignRequest.findById(req.params.id);

      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }

      project.assignedDesigner = designerId;
      project.status = "DESIGNER_ASSIGNED";

      await project.save();

      res.json({ message: "Designer assigned successfully" });

    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);



router.patch(
  "/withdraw/:id",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {

      const withdrawal = await Withdrawal.findById(req.params.id);

      if (!withdrawal)
        return res.status(404).json({ message: "Not found" });

      if (withdrawal.status === "APPROVED")
        return res.status(400).json({ message: "Already approved" });

      const designerId = withdrawal.designer;

      // 1️⃣ Calculate total earnings (PAID payments)
      const totalEarningsAgg = await Payment.aggregate([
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
        totalEarningsAgg.length > 0 ? totalEarningsAgg[0].total : 0;

      // 2️⃣ Calculate total already withdrawn
      const totalWithdrawnAgg = await Withdrawal.aggregate([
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
        totalWithdrawnAgg.length > 0 ? totalWithdrawnAgg[0].total : 0;

      const availableBalance = totalEarnings - totalWithdrawn;

      // 3️⃣ Check balance
      if (availableBalance < withdrawal.amount)
        return res.status(400).json({ message: "Insufficient balance" });

      // 4️⃣ Approve withdrawal
      withdrawal.status = "APPROVED";
      await withdrawal.save();

      res.json({
        message: "Withdrawal approved successfully",
        availableBalance: availableBalance - withdrawal.amount
      });

    } catch (error) {
      console.error("Withdraw Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);


// ================= DASHBOARD STATS =================
router.get(
  "/dashboard",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {

      const totalUsers = await User.countDocuments({ role: "customer" });

      const activeDesigners = await User.countDocuments({
        role: "designer",
        isVerified: true
      });

      const pendingPayments = await Payment.countDocuments({
        status: "PENDING"
      });

      res.json({
        totalUsers,
        totalProjects: activeDesigners,
        totalRevenue: pendingPayments
      });

    } catch (error) {
      console.error("Dashboard Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

// ================= RECENT PROJECTS =================
router.get(
  "/recent-projects",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {

      const projects = await DesignRequest.find()
        .populate("customer", "name")
        .sort({ createdAt: -1 })
        .limit(5);

      res.json(projects);

    } catch (error) {
      console.error("Recent Projects Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

// ================= ADMIN NOTIFICATIONS =================
router.get(
  "/notifications",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {

      const notifications = await Notification.find()
        .sort({ createdAt: -1 });

      res.json(notifications);

    } catch (error) {
      console.error("Admin Notifications Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.delete("/users/:id", protect, authorize("admin"), async (req, res) => {
  try {
    await User.findByIdAndDelete(req.params.id);
    res.json({ message: "User deleted" });
  } catch (err) {
    res.status(500).json({ message: "Delete failed" });
  }
});

router.put("/users/block/:id", protect, authorize("admin"), async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.params.id, { isBlocked: true });
    res.json({ message: "User blocked" });
  } catch (err) {
    res.status(500).json({ message: "Block failed" });
  }
});

router.put("/users/unblock/:id", protect, authorize("admin"), async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.params.id, { isBlocked: false });
    res.json({ message: "User unblocked" });
  } catch (err) {
    res.status(500).json({ message: "Unblock failed" });
  }
});

// ================= ADMIN PROJECTS =================
router.get(
  "/projects",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {

      const projects = await DesignRequest.find()
        .populate("customer", "name email")
        .populate("assignedDesigner", "name email")
        .sort({ createdAt: -1 });

      res.json(projects);

    } catch (error) {
      console.error("Admin Projects Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);


// ================= ADMIN PAYMENTS =================
router.get(
  "/payments",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {
      const payments = await Payment.find()
        .populate("customer", "name")
        .populate("designer", "name")
        .populate("project", "roomType")
        .sort({ createdAt: -1 });

      res.json(payments);
    } catch (error) {
      console.error("Admin Payments Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

// ================= ADMIN WITHDRAWALS =================
router.get(
  "/withdrawals",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {
      const withdrawals = await Withdrawal.find()
        .populate("designer", "name")
        .sort({ createdAt: -1 });

      res.json(withdrawals);
    } catch (error) {
      console.error("Admin Withdrawal Error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);


router.get("/report-stats", async (req, res) => {
  try {

    const totalUsers = await User.countDocuments();
    const totalDesigners = await DesignRequest.countDocuments();
    const totalReviews = await Review.countDocuments();

    res.json({
      totalProjects: totalUsers,
      satisfiedUsers: totalReviews,
      designerProductivity: totalDesigners
    });

  } catch (error) {
    res.status(500).json({ error: "Server error" });
  }
});

router.get("/growth-data", async (req, res) => {
  try {

    const users = await User.countDocuments();
    const requests = await DesignRequest.countDocuments();
    const reviews = await Review.countDocuments();

    res.json({
      labels: ["Users", "Design Requests", "Reviews"],
      values: [users, requests, reviews]
    });

  } catch (error) {
    res.status(500).json({ error: "Server error" });
  }
});

// ================= MONTHLY USER GROWTH =================
router.get("/monthly-growth", async (req, res) => {
  try {

    const result = await User.aggregate([
      {
        $group: {
          _id: { $month: "$createdAt" },
          count: { $sum: 1 }
        }
      }
    ]);

    const months = [
      "Jan","Feb","Mar","Apr","May","Jun",
      "Jul","Aug","Sep","Oct","Nov","Dec"
    ];

    // create array of 12 months with 0
    let monthlyData = new Array(12).fill(0);

    result.forEach(item => {
      monthlyData[item._id - 1] = item.count;
    });

    // rotate months so December comes first
    const labels = [...months.slice(11), ...months.slice(0,11)];
    const values = [...monthlyData.slice(11), ...monthlyData.slice(0,11)];

    res.json({
      labels,
      values
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
});

// ================= PAYMENT ANALYTICS =================
router.get("/payment-stats", async (req,res)=>{

  try{

    const totalPayments = await Payment.countDocuments();

    const totalRevenueAgg = await Payment.aggregate([
      {
        $group:{
          _id:null,
          total:{ $sum:"$amount" }
        }
      }
    ]);

    const totalRevenue =
      totalRevenueAgg.length > 0 ? totalRevenueAgg[0].total : 0;

    res.json({
      payments: totalPayments,
      revenue: totalRevenue
    });

  }catch(error){
    res.status(500).json({message:"Server error"});
  }

});

// ================= DOWNLOAD REPORT =================
const PDFDocument = require("pdfkit");
const { ChartJSNodeCanvas } = require("chartjs-node-canvas");

// ─────────────────────────────────────────────────────────────────────────────
//  HAVEN INTERIORS — REDESIGNED REPORT GENERATOR
//  Same colour palette, completely new visual language:
//    • Diagonal split header with geometric accent
//    • KPI cards with top-border glow & sparkline hint
//    • "Insight Strip" with key takeaway callouts
//    • Timeline-style designer list with role tags
//    • Table with inline progress-bar column
//    • Chapter page-number chips
// ─────────────────────────────────────────────────────────────────────────────

router.get("/download-report", async (req, res) => {

  const users    = await User.countDocuments();
  const reviews  = await Review.countDocuments();
  const requests = await DesignRequest.countDocuments();
  const payments = await Payment.countDocuments();

  const designers = await User.find({ role: "designer" }).limit(5);
  const projects  = await DesignRequest.find().limit(5);

  const doc = new PDFDocument({ margin: 0, size: "A4" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", "attachment; filename=haven-report.pdf");
  doc.pipe(res);

  const W      = doc.page.width;   // 595
  const H      = doc.page.height;  // 842
  const MARGIN = 40;

  // ── PALETTE (unchanged) ───────────────────────────────────────────────────
  const NAVY   = "#0C2C55";
  const TEAL   = "#629FAD";
  const PURPLE = "#6a4c93";
  const GREEN  = "#2da54e";
  const WHITE  = "#ffffff";
  const LIGHT  = "#f4f7fb";
  const SMOKE  = "#e8edf4";

  // ── DATE ──────────────────────────────────────────────────────────────────
  const today = new Date().toLocaleDateString("en-IN", {
    day: "2-digit", month: "long", year: "numeric"
  });

  // ══════════════════════════════════════════════════════════════════════════
  //  SHARED HELPERS
  // ══════════════════════════════════════════════════════════════════════════

  /** Filled rounded rectangle */
  function rRect(x, y, w, h, r, color, opacity = 1) {
    doc.save()
       .roundedRect(x, y, w, h, r)
       .fillOpacity(opacity)
       .fill(color)
       .restore();
  }

  /** Stroked rounded rectangle */
  function rRectStroke(x, y, w, h, r, color, lw = 0.6) {
    doc.save()
       .roundedRect(x, y, w, h, r)
       .lineWidth(lw)
       .strokeColor(color)
       .stroke()
       .restore();
  }

  /**
   * KPI card — new style:
   *  • white card with thick top-border accent bar
   *  • icon placeholder circle top-right
   *  • big number + label
   *  • subtle bottom tag
   */
  function kpiCard(x, y, label, value, accent, tag = "") {
    const CW = 118, CH = 90, R = 6;

    // drop-shadow
    rRect(x + 2, y + 2, CW, CH, R, "#000000", 0.07);

    // card body
    rRect(x, y, CW, CH, R, WHITE);

    // thick top accent border (4 px)
    rRect(x, y, CW, 4, R, accent);
    doc.rect(x, y + 2, CW, 2).fill(accent); // square off bottom of top pill

    // icon circle (decorative)
    doc.save()
       .circle(x + CW - 18, y + 22, 12)
       .fillOpacity(0.12)
       .fill(accent)
       .restore();
    doc.save()
       .circle(x + CW - 18, y + 22, 6)
       .fillOpacity(0.25)
       .fill(accent)
       .restore();

    // value
    doc.font("Helvetica-Bold")
       .fontSize(26)
       .fillColor(NAVY)
       .fillOpacity(1)
       .text(String(value), x + 12, y + 14, { width: CW - 40, align: "left" });

    // label
    doc.font("Helvetica-Bold")
       .fontSize(7.5)
       .fillColor("#888888")
       .text(label.toUpperCase(), x + 12, y + 52, { charSpacing: 0.8, width: CW - 24 });

    // bottom tag chip
    if (tag) {
      rRect(x + 10, y + CH - 18, CW - 20, 12, 4, accent, 0.10);
      doc.font("Helvetica")
         .fontSize(6.5)
         .fillColor(accent)
         .text(tag, x + 10, y + CH - 16, { width: CW - 20, align: "center" });
    }
  }

  /**
   * Insight callout strip — a coloured ribbon with an icon dot and text
   */
  function insightStrip(x, y, w, text, accent) {
    rRect(x, y, w, 28, 5, accent, 0.10);
    // left pill
    rRect(x, y, 5, 28, 5, accent);
    doc.rect(x + 2, y, 3, 28).fill(accent);
    // dot
    doc.save().circle(x + 18, y + 14, 5).fill(accent).restore();
    doc.font("Helvetica-Bold").fontSize(7).fillColor(accent)
       .text("!", x + 14, y + 10, { width: 10, align: "center" });
    // text
    doc.font("Helvetica").fontSize(8.5).fillColor(NAVY)
       .text(text, x + 32, y + 9, { width: w - 40 });
  }

  /**
   * Diagonal header (full width).
   * Left half = NAVY, right half = diagonal clip with TEAL accent.
   */
  function drawHeader(doc, pageTitle) {
    // full navy band
    doc.rect(0, 0, W, 110).fill(NAVY);

    // diagonal teal accent — clipped triangle top-right
    doc.save()
       .moveTo(W * 0.55, 0)
       .lineTo(W, 0)
       .lineTo(W, 110)
       .lineTo(W * 0.72, 110)
       .fillOpacity(0.18)
       .fill(TEAL)
       .restore();

    // second smaller triangle
    doc.save()
       .moveTo(W * 0.72, 0)
       .lineTo(W, 0)
       .lineTo(W, 70)
       .fillOpacity(0.28)
       .fill(TEAL)
       .restore();

    // large decorative circle (top-right bleed)
    doc.save().circle(W + 10, -10, 80).fillOpacity(0.06).fill(WHITE).restore();
    doc.save().circle(W - 20, 115, 40).fillOpacity(0.08).fill(TEAL).restore();

    // logo
    try {
      doc.image("public/images/logo1.png", MARGIN, 1, { width: 50, height: 90 });
    } catch (_) {}

    // brand name
    doc.font("Helvetica-Bold").fontSize(20).fillColor("#ebebd5")
       .text("Haven Interiors", MARGIN + 58, 30);

    // page title tag
    rRect(MARGIN + 58, 56, 130, 16, 3, TEAL, 0.30);
    doc.font("Helvetica").fontSize(8.5).fillColor(TEAL)
       .text(pageTitle.toUpperCase(), MARGIN + 62, 59, { charSpacing: 0.6 });

    // date — right
    doc.font("Helvetica").fontSize(8).fillColor("rgba(255,255,255,0.50)")
       .text(`${today}`, 0, 92, { align: "right", width: W - MARGIN });
  }

  /**
   * Page-number chip (bottom-right corner)
   */
  function pageChip(pageNum) {
    rRect(W - MARGIN - 36, H - 28, 36, 18, 9, NAVY);
    doc.font("Helvetica-Bold").fontSize(8).fillColor(WHITE)
       .text(`${pageNum}`, W - MARGIN - 36, H - 23, { width: 36, align: "center" });
  }

  /**
   * Standard footer band
   */
  function footer(pageNum) {
    doc.rect(0, H - 36, W, 36).fill(LIGHT);
    doc.moveTo(0, H - 36).lineTo(W, H - 36).lineWidth(0.5).strokeColor(SMOKE).stroke();
    doc.font("Helvetica").fontSize(7.5).fillColor("#aaaaaa")
       .text("Haven Interiors Analytics System  •  Confidential  •  © 2026",
             MARGIN, H - 22, { width: W - 2 * MARGIN });
    pageChip(pageNum);
  }

  /**
   * Section heading with double-rule design
   */
  function sectionHead(label, y) {
    // left accent square
    rRect(MARGIN, y, 3, 14, 1, TEAL);
    doc.font("Helvetica-Bold").fontSize(10).fillColor(NAVY)
       .text(label, MARGIN + 10, y, { charSpacing: 1.2 });
    // full rule
    doc.moveTo(MARGIN, y + 18).lineTo(W - MARGIN, y + 18)
       .lineWidth(0.4).strokeColor(SMOKE).stroke();
    // short teal accent rule
    doc.moveTo(MARGIN, y + 18).lineTo(MARGIN + 60, y + 18)
       .lineWidth(1.2).strokeColor(TEAL).stroke();
    return y + 28;
  }

  /**
   * Inline progress bar
   */
  function progressBar(x, y, w, h, pct, color) {
    rRect(x, y, w, h, h / 2, SMOKE);
    rRect(x, y, Math.max(w * pct, h), h, h / 2, color);
  }

  // ══════════════════════════════════════════════════════════════════════════
  //  CHARTS
  // ══════════════════════════════════════════════════════════════════════════

  // Line chart — wider, full-width card
  const lineCanvas = new ChartJSNodeCanvas({ width: 500, height: 190, backgroundColour: "white" });
  const lineBuffer = await lineCanvas.renderToBuffer({
    type: "line",
    data: {
      labels: ["Oct", "Nov", "Dec", "Jan", "Feb", "Mar"],
      datasets: [{
        label: "Users",
        data: [1, 2, 3, 1, 1, 0],
        borderColor: TEAL,
        backgroundColor: "rgba(98,159,173,0.18)",
        fill: true,
        tension: 0.45,
        pointRadius: 5,
        pointBackgroundColor: WHITE,
        pointBorderColor: TEAL,
        pointBorderWidth: 2.5,
        borderWidth: 2.5
      }, {
        label: "Requests",
        data: [0, 1, 2, 1, 0, 1],
        borderColor: PURPLE,
        backgroundColor: "rgba(106,76,147,0.08)",
        fill: true,
        tension: 0.45,
        pointRadius: 4,
        pointBackgroundColor: WHITE,
        pointBorderColor: PURPLE,
        pointBorderWidth: 2,
        borderWidth: 2,
        borderDash: [4, 3]
      }]
    },
    options: {
      plugins: {
        legend: {
          labels: { font: { size: 10 }, color: "#444", boxWidth: 14, padding: 16 }
        }
      },
      scales: {
        x: { grid: { color: "#f0f0f0" }, ticks: { color: "#888", font: { size: 9 } } },
        y: {
          grid: { color: "#f0f0f0" },
          ticks: { color: "#888", font: { size: 9 }, stepSize: 1 },
          beginAtZero: true
        }
      }
    }
  });

  // Doughnut — wider canvas for horizontal layout (chart left, legend right)
  const pieCanvas = new ChartJSNodeCanvas({ width: 500, height: 160, backgroundColour: "white" });
  const pieBuffer = await pieCanvas.renderToBuffer({
    type: "doughnut",
    data: {
      labels: ["Payments", "Requests", "Reviews"],
      datasets: [{
        data: [payments, requests, reviews],
        backgroundColor: [TEAL, PURPLE, GREEN],
        borderWidth: 3,
        borderColor: WHITE,
        hoverOffset: 8
      }]
    },
    options: {
      cutout: "62%",
      plugins: {
        legend: {
          position: "right",
          labels: { font: { size: 10 }, color: "#444", padding: 16, boxWidth: 12 }
        }
      }
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  //  PAGE 1
  // ══════════════════════════════════════════════════════════════════════════

  drawHeader(doc, "Admin Analytics Report");

  // page background
  doc.rect(0, 110, W, H - 110).fill(LIGHT);
  // white content area inset
  rRect(MARGIN - 10, 118, W - 2 * (MARGIN - 10), H - 155, 8, WHITE);

  let curY = 136;

  // ── OVERVIEW ──────────────────────────────────────────────────────────────
  curY = sectionHead("OVERVIEW", curY);

  const GAP = 12;
  const CW  = 118;
  const totalW = 4 * CW + 3 * GAP;
  const cardX  = (W - totalW) / 2;

  kpiCard(cardX,              curY, "Total Users",     users,    TEAL,   "Platform members");
  kpiCard(cardX + CW + GAP,   curY, "Design Requests", requests, PURPLE, "All time");
  kpiCard(cardX + 2*(CW+GAP), curY, "Reviews",         reviews,  GREEN,  "Client feedback");
  kpiCard(cardX + 3*(CW+GAP), curY, "Payments",        payments, NAVY,   "Transactions");

  curY += 90 + 18;

  // ── INSIGHT STRIP ─────────────────────────────────────────────────────────
  const insightW = (W - 2 * MARGIN - 10) / 2 - 4;
  insightStrip(MARGIN, curY, insightW,
    `${users} registered users across all roles on the platform.`, TEAL);
  insightStrip(MARGIN + insightW + 8, curY, insightW,
    `${requests} design requests with ${payments} completed payments.`, PURPLE);

  curY += 28 + 20;

  // ── ANALYTICS — line chart full width, doughnut below filling page ────────
  curY = sectionHead("ANALYTICS", curY);

  const chartW = W - 2 * MARGIN;

  // ── Line chart card (full width) ──────────────────────────────────────────
  // Card height is fixed; image is constrained to fit inside it exactly
  const lcCardH  = 200;
  const lcImgH   = lcCardH - 42;   // 42 = top accent(3) + title(14) + subtitle(12) + gap(13)
  const lcImgW   = chartW - 8;

  rRect(MARGIN, curY, chartW, lcCardH, 8, WHITE);
  rRectStroke(MARGIN, curY, chartW, lcCardH, 8, SMOKE);
  rRect(MARGIN, curY, chartW, 3, 8, TEAL);
  doc.rect(MARGIN, curY + 1, chartW, 2).fill(TEAL);

  doc.font("Helvetica-Bold").fontSize(9).fillColor(NAVY)
     .text("Monthly Growth Trends", MARGIN + 12, curY + 12);
  doc.font("Helvetica").fontSize(7.5).fillColor("#aaaaaa")
     .text("Users vs Requests — last 6 months", MARGIN + 12, curY + 26);
  doc.image(lineBuffer, MARGIN + 4, curY + 40, { width: lcImgW, height: lcImgH });

  curY += lcCardH + 10;

  // ── Doughnut card — fills ALL remaining space above footer exactly ─────────
  const footerTop = H - 36;
  const pcH = footerTop - curY - 8;   // 8px breathing gap before footer

  rRect(MARGIN, curY, chartW, pcH, 8, WHITE);
  rRectStroke(MARGIN, curY, chartW, pcH, 8, SMOKE);
  rRect(MARGIN, curY, chartW, 3, 8, PURPLE);
  doc.rect(MARGIN, curY + 1, chartW, 2).fill(PURPLE);

  doc.font("Helvetica-Bold").fontSize(9).fillColor(NAVY)
     .text("Activity Distribution", MARGIN + 12, curY + 12);
  doc.font("Helvetica").fontSize(7.5).fillColor("#aaaaaa")
     .text("Payments · Requests · Reviews", MARGIN + 12, curY + 26);

  // Render doughnut centred, scaled to fill the available card body height
  const pieAreaH = pcH - 40;
  const pieAreaW = chartW - 8;
  // Keep native aspect ratio (500×160) but fit within available area
  const pieScale = Math.min(pieAreaW / 500, pieAreaH / 160);
  const pieImgW  = Math.round(500 * pieScale);
  const pieImgH  = Math.round(160 * pieScale);
  doc.image(pieBuffer,
    MARGIN + (chartW - pieImgW) / 2,
    curY + 38 + (pieAreaH - pieImgH) / 2,
    { width: pieImgW, height: pieImgH }
  );

  footer(1);

  // ══════════════════════════════════════════════════════════════════════════
  //  PAGE 2
  // ══════════════════════════════════════════════════════════════════════════
  doc.addPage({ margin: 0, size: "A4" });
  drawHeader(doc, "Team & Projects");
  doc.rect(0, 110, W, H - 110).fill(LIGHT);
  rRect(MARGIN - 10, 118, W - 2 * (MARGIN - 10), H - 155, 8, WHITE);

  curY = 136;

  // ── TOP DESIGNERS — timeline style ────────────────────────────────────────
  curY = sectionHead("TOP DESIGNERS", curY);

  const ACCENT_POOL = [TEAL, PURPLE, GREEN, NAVY, TEAL];
  const ROLE_TAGS   = ["Senior Designer", "Interior Specialist", "3D Visualizer", "Concept Artist", "Design Lead"];

  designers.forEach((d, i) => {
    const rowY   = curY + i * 46;
    const accent = ACCENT_POOL[i % 5];

    // timeline connector (vertical dashed line)
    if (i < designers.length - 1) {
      doc.save()
         .moveTo(MARGIN + 20, rowY + 34)
         .lineTo(MARGIN + 20, rowY + 46)
         .lineWidth(1)
         .dash(2, { space: 2 })
         .strokeColor(SMOKE)
         .stroke()
         .restore();
    }

    // numbered avatar
    doc.save()
       .circle(MARGIN + 20, rowY + 18, 17)
       .fillOpacity(0.12)
       .fill(accent)
       .restore();
    doc.save()
       .circle(MARGIN + 20, rowY + 18, 13)
       .fill(accent)
       .restore();
    doc.font("Helvetica-Bold").fontSize(10).fillColor(WHITE)
       .text(String(i + 1), MARGIN + 8, rowY + 13, { width: 24, align: "center" });

    // name
    doc.font("Helvetica-Bold").fontSize(11).fillColor(NAVY)
       .text(d.name || "Designer Name", MARGIN + 46, rowY + 8);

    // email
    doc.font("Helvetica").fontSize(8.5).fillColor("#888888")
       .text(d.email || "—", MARGIN + 46, rowY + 24);

    // role tag chip
    const tag = ROLE_TAGS[i % ROLE_TAGS.length];
    const tagW = doc.widthOfString(tag, { fontSize: 7 }) + 14;
    rRect(W - MARGIN - tagW - 2, rowY + 10, tagW + 2, 16, 8, accent, 0.12);
    doc.font("Helvetica-Bold").fontSize(7).fillColor(accent)
       .text(tag, W - MARGIN - tagW, rowY + 14, { width: tagW });
  });

  curY += designers.length * 46 + 20;

  // ── PROJECT TABLE with progress bars ──────────────────────────────────────
  curY = sectionHead("PROJECT PROGRESS", curY);

  const COL    = { idx: MARGIN + 4, room: MARGIN + 30, status: 250, progress: 360, budget: 470 };
  const ROW_H  = 34;
  const TABLE_W = W - 2 * MARGIN;

  // header
  rRect(MARGIN, curY, TABLE_W, ROW_H, 6, NAVY);
  // left teal accent on header
  rRect(MARGIN, curY, 4, ROW_H, 0, TEAL);

  doc.font("Helvetica-Bold").fontSize(8.5).fillColor(WHITE);
  doc.text("#",           COL.idx,      curY + 11);
  doc.text("ROOM TYPE",   COL.room,     curY + 11);
  doc.text("STATUS",      COL.status,   curY + 11);
  doc.text("COMPLETION",  COL.progress, curY + 11);
  doc.text("BUDGET",      COL.budget,   curY + 11);

  curY += ROW_H;

  const statusMeta = (s) => {
    const m = (s || "").toLowerCase();
    if (m.includes("complet"))  return { color: GREEN,  pct: 1.0,  label: "COMPLETED" };
    if (m.includes("progress")) return { color: TEAL,   pct: 0.60, label: "IN PROGRESS" };
    if (m.includes("pending"))  return { color: PURPLE, pct: 0.20, label: "PENDING" };
    return                               { color: "#aaaaaa", pct: 0.05, label: (s||"—").toUpperCase() };
  };

  projects.forEach((p, i) => {
    if (curY + ROW_H > H - 50) {
      footer(2);
      doc.addPage({ margin: 0, size: "A4" });
      drawHeader(doc, "Project Overflow");
      doc.rect(0, 110, W, H - 110).fill(LIGHT);
      rRect(MARGIN - 10, 118, W - 2 * (MARGIN - 10), H - 155, 8, WHITE);
      curY = 136;
    }

    const rowBg = i % 2 === 0 ? WHITE : "#f9fbfd";
    doc.rect(MARGIN, curY, TABLE_W, ROW_H).fill(rowBg);

    // bottom rule
    doc.moveTo(MARGIN, curY + ROW_H).lineTo(MARGIN + TABLE_W, curY + ROW_H)
       .lineWidth(0.3).strokeColor(SMOKE).stroke();

    const { color, pct, label } = statusMeta(p.status);
    const budget = new Intl.NumberFormat("en-IN").format(p.budget || 0);

    // index
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#cccccc")
       .text(String(i + 1).padStart(2, "0"), COL.idx, curY + 13);

    // room type
    doc.font("Helvetica").fontSize(9).fillColor(NAVY)
       .text(p.roomType || "—", COL.room, curY + 12, { width: 100 });

    // status badge (pill)
    const badgeW = 74, badgeH = 14;
    const badgeY = curY + (ROW_H - badgeH) / 2;
    rRect(COL.status, badgeY, badgeW, badgeH, 7, color, 0.12);
    doc.font("Helvetica-Bold").fontSize(6.5).fillColor(color)
       .text(label, COL.status, badgeY + 3.5, { width: badgeW, align: "center" });

    // progress bar
    progressBar(COL.progress, curY + 13, 90, 8, pct, color);
    doc.font("Helvetica").fontSize(6.5).fillColor("#aaaaaa")
       .text(`${Math.round(pct * 100)}%`, COL.progress + 94, curY + 12);

    // budget
    doc.font("Helvetica-Bold").fontSize(9).fillColor(NAVY)
       .text(`Rs. ${budget}`, COL.budget, curY + 12);

    curY += ROW_H;
  });

  // summary insight after table
  curY += 14;
  if (curY + 28 < H - 50) {
    const totalBudget = projects.reduce((s, p) => s + (p.budget || 0), 0);
    const fmtBudget   = new Intl.NumberFormat("en-IN").format(totalBudget);
    insightStrip(MARGIN, curY, W - 2 * MARGIN,
      `Combined project budget across ${projects.length} listed projects: Rs. ${fmtBudget}`, GREEN);
    curY += 36;
  }

  // ── FILL remaining blank space with a summary stats band ──────────────────
  const remainingH = (H - 36) - curY - 8;
  if (remainingH > 60) {
    // Decorative summary band
    rRect(MARGIN, curY, W - 2 * MARGIN, remainingH, 8, LIGHT);
    rRectStroke(MARGIN, curY, W - 2 * MARGIN, remainingH, 8, SMOKE);

    // Title
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor(NAVY)
       .text("QUICK SUMMARY", MARGIN + 16, curY + 16, { charSpacing: 1 });
    doc.moveTo(MARGIN + 16, curY + 30).lineTo(W - MARGIN - 16, curY + 30)
       .lineWidth(0.4).strokeColor(SMOKE).stroke();
    doc.moveTo(MARGIN + 16, curY + 30).lineTo(MARGIN + 70, curY + 30)
       .lineWidth(1.2).strokeColor(TEAL).stroke();

    // Four summary stat pills in a row
    const pillData = [
      { label: "Total Designers",  value: designers.length, color: TEAL   },
      { label: "Total Projects",   value: projects.length,  color: PURPLE },
      { label: "Completed",        value: projects.filter(p => (p.status||"").toLowerCase().includes("complet")).length, color: GREEN },
      { label: "In Progress",      value: projects.filter(p => (p.status||"").toLowerCase().includes("progress")).length, color: NAVY  },
    ];

    const pillW   = (W - 2 * MARGIN - 48) / 4;
    const pillY   = curY + 42;
    const pillH   = Math.min(remainingH - 54, 70);

    pillData.forEach((d, i) => {
      const px = MARGIN + 16 + i * (pillW + 16);
      rRect(px, pillY, pillW, pillH, 6, WHITE);
      rRect(px, pillY, pillW, 3, 6, d.color);
      doc.rect(px, pillY + 1, pillW, 2).fill(d.color);

      doc.font("Helvetica-Bold").fontSize(20).fillColor(d.color)
         .text(String(d.value), px + 8, pillY + 10, { width: pillW - 16, align: "center" });
      doc.font("Helvetica").fontSize(7).fillColor("#888888")
         .text(d.label.toUpperCase(), px + 8, pillY + 38, { width: pillW - 16, align: "center", charSpacing: 0.5 });
    });
  }

  footer(2);
  doc.end();
});

// MARK ADMIN NOTIFICATION AS READ
router.patch(
  "/notifications/:id/read",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {
      const notification = await Notification.findByIdAndUpdate(
        req.params.id,
        { isRead: true },
        { new: true }
      );

      if (!notification) {
        return res.status(404).json({ message: "Notification not found" });
      }

      res.json({
        message: "Admin notification marked as read",
        notification
      });

    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.patch(
  "/notifications/mark-all-read",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {
      await Notification.updateMany(
        { isRead: false },
        { isRead: true }
      );

      res.json({ message: "All admin notifications marked as read" });

    } catch (error) {
      res.status(500).json({ message: "Server error" });
    }
  }
);

// ================= TOP DESIGNERS BY RATING =================
router.get("/top-designers-rating", async (req, res) => {
  try {

    const designers = await User.find({ role: "designer" });

    const result = [];

    for (let d of designers) {

      const reviews = await Review.find({ designer: d._id });

      const avgRating =
        reviews.length > 0
          ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
          : 0;

      result.push({
        name: d.name,
        email: d.email,
        rating: avgRating.toFixed(1),
        totalReviews: reviews.length
      });
    }

    result.sort((a,b) => b.rating - a.rating);

    res.json(result.slice(0,5));

  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
});

router.get("/pie-data", async (req, res) => {
  try {

    const payments = await Payment.countDocuments();
    const projects = await DesignRequest.countDocuments();
    const reviews = await Review.countDocuments();

    res.json({
      labels: ["Payments", "Projects", "Reviews"],
      values: [payments, projects, reviews]
    });

  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});



module.exports = router;
