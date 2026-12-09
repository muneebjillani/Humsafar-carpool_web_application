const mongoose = require("mongoose");

const rideRequestSchema = new mongoose.Schema(
  {
    ride: { type: mongoose.Schema.Types.ObjectId, ref: "Ride", required: true },
    passenger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    pickupPoint: { type: String, required: true },
    status: {
      type: String,
      enum: ["pending", "accepted", "declined", "withdrawn", "cancelled"],
      default: "pending",
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("RideRequest", rideRequestSchema);
