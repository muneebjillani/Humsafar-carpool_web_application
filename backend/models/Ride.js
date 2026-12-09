const mongoose = require("mongoose");

const rideSchema = new mongoose.Schema(
  {
    driver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    passenger: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    start: { type: String, required: true },
    destination: { type: String, required: true },
    departureTime: { type: Date, required: true },
    fare: { type: Number, required: true },
    womenOnly: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["open", "matched", "in_progress", "completed", "cancelled"],
      default: "open",
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Ride", rideSchema);
