const mongoose = require("mongoose");

const designRequestSchema = new mongoose.Schema(
  {
    // Customer who created the request
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    // Assigned designer (added by admin)
    assignedDesigner: {
  type: require("mongoose").Schema.Types.ObjectId,
  ref: "User",
  default: null
},

    roomType: {
      type: String,
      required: true,
    },

    budget: {
      type: Number,
      required: true,
    },

    stylePreference: {
      type: String,
    },

    description: {
      type: String,
      required: true,
    },

    referenceImages: {
      type: [String], // image URLs or filenames
      default: [],
    },
    quotations: [
  {
    designer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    },
    scope: String,
    amount: Number,
    days: Number,
    submittedAt: Date
  }
],
    status: {
      type: String,
      enum: [
        "REQUEST_CREATED",
        "DESIGNER_ASSIGNED",
        "PROPOSAL_SUBMITTED",
        "IN_PROGRESS",
        "COMPLETED",
        "CLOSED",
      ],
      default: "REQUEST_CREATED",
    },
     reviews: [{
 type: mongoose.Schema.Types.ObjectId,
 ref: "Review"
}]
    
  },
  {
    timestamps: true,
  }
);


module.exports = mongoose.model("DesignRequest", designRequestSchema);
