const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const path = require("path");
// DB
const connectDB = require("./config/db");


const http = require("http");
const { Server } = require("socket.io");

// Routes
const authRoutes = require("./routes/authRoutes");
const customerRoutes = require("./routes/customerRoutes");
const designerRoutes = require("./routes/designerRoutes");
const adminRoutes = require("./routes/adminRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const messageRoutes = require("./routes/messageRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
// Config
dotenv.config();
connectDB();

const app = express();
const server = http.createServer(app);
// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static("uploads"));
// Routes middleware
app.use("/api/auth", authRoutes);
app.use("/api/customer", customerRoutes);
app.use("/api/designer", designerRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/reviews", reviewRoutes);
// Health check


app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// Setup Socket.io
const io = new Server(server, {
  cors: {
    origin: "*",
  },
});



// Make io accessible in routes
app.set("io", io);

io.on("connection", (socket) => {
  console.log("🟢 User Connected:", socket.id);

  socket.on("join", (userId) => {
    socket.join(userId);
    console.log("User joined room:", userId);
  });

  socket.on("disconnect", () => {
    console.log("🔴 User Disconnected");
  });
});

// Server start
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});