const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
    },

    passwordHash: {
      type: String,
      required: true,
    },

    role: {
      type: String,
      enum: ["customer", "designer", "admin"],
      default: "customer",
    },

    isVerified: {
      type: Boolean,
      default: false, // designers need admin approval
    },
    phone: {
  type: String,
},

dob: {
  type: Date,
},

address: {
  type: String,
},
profileImage: {
  type: String,
},
bio: {
  type: String,
},
portfolioLink: {
  type: String,
},
isBlocked: {
  type: Boolean,
  default: false
},
walletBalance: {
  type: Number,
  default: 0
},
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("User", userSchema);
