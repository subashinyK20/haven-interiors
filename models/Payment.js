// models/Payment.js
const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema({
  project: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "DesignRequest",
    required: true
  },
  customer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  designer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  status: {
    type: String,
    enum: ["PENDING", "PAID"],
    default: "PENDING"
  }
}, { timestamps: true });

module.exports = mongoose.model("Payment", paymentSchema);