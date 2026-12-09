const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("./models/User");
const Ride = require("./models/Ride");
const auth = require("./middleware/auth");
const RideRequest = require("./models/RideRequest");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

mongoose
  .connect("mongodb://127.0.0.1:27017/humsafar")
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.log("MongoDB error:", err));

app.get("/", (req, res) => {
  res.send("Humsafar server is running");
});

app.post("/api/signup", async (req, res) => {
  try {
    const { name, phoneNumber, password, gender } = req.body;

    const existingUser = await User.findOne({ phoneNumber });
    if (existingUser) {
      return res
        .status(400)
        .json({ message: "Phone number already registered" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = new User({
      name,
      phoneNumber,
      password: hashedPassword,
      gender,
    });

    await newUser.save();
    res.status(201).json({ message: "Account created successfully" });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const { phoneNumber, password } = req.body;

    const user = await User.findOne({ phoneNumber });
    if (!user) {
      return res
        .status(400)
        .json({ message: "Invalid phone number or password" });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res
        .status(400)
        .json({ message: "Invalid phone number or password" });
    }

    const token = jwt.sign({ userId: user._id }, "humsafar_secret_key", {
      expiresIn: "7d",
    });
    res.json({ message: "Login successful", token });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

app.get("/api/me", auth, async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("-password");
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

app.post("/api/driver/apply", auth, async (req, res) => {
  try {
    const { cnic, licenseNumber, vehicleType, vehicleRegNumber } = req.body;

    const duplicate = await User.findOne({
      _id: { $ne: req.userId },
      $or: [{ cnic }, { vehicleRegNumber }],
    });
    if (duplicate) {
      return res
        .status(400)
        .json({ message: "CNIC or vehicle already used by another account" });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.userId,
      {
        cnic,
        licenseNumber,
        vehicleType,
        vehicleRegNumber,
        driverStatus: "pending",
      },
      { new: true },
    ).select("-password");

    res.json({ message: "Driver application submitted", user: updatedUser });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

app.patch("/api/driver/verify", auth, async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.userId,
      { driverStatus: "verified" },
      { new: true },
    ).select("-password");

    res.json({ message: "Driver verified", user });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

app.post("/api/rides", auth, async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (user.driverStatus !== "verified") {
      return res
        .status(403)
        .json({ message: "Only verified drivers can post rides" });
    }

    const activeRide = await Ride.findOne({
      driver: req.userId,
      status: { $in: ["open", "matched", "in_progress"] },
    });
    if (activeRide) {
      return res
        .status(400)
        .json({ message: "You already have an open or active ride" });
    }

    const { start, destination, departureTime, fare, womenOnly } = req.body;

    if (new Date(departureTime) <= new Date()) {
      return res
        .status(400)
        .json({ message: "Departure time must be in the future" });
    }

    if (womenOnly && user.gender !== "female") {
      return res
        .status(403)
        .json({ message: "Women-only filter is only for women users" });
    }

    const ride = new Ride({
      driver: req.userId,
      start,
      destination,
      departureTime,
      fare,
      womenOnly: Boolean(womenOnly),
    });

    await ride.save();
    res.status(201).json({ message: "Ride posted", ride });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

app.get("/api/rides", auth, async (req, res) => {
  try {
    const { start, destination, womenOnly } = req.query;

    const filter = {
      status: "open",
      departureTime: { $gt: new Date() },
    };

    if (start) filter.start = new RegExp(start, "i");
    if (destination) filter.destination = new RegExp(destination, "i");
    if (womenOnly === "true") filter.womenOnly = true;

    const rides = await Ride.find(filter)
      .populate("driver", "name vehicleType vehicleRegNumber")
      .sort({ departureTime: 1 });

    res.json(rides);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

app.post("/api/rides/:rideId/request", auth, async (req, res) => {
  try {
    const ride = await Ride.findById(req.params.rideId);
    if (!ride || ride.status !== "open") {
      return res.status(400).json({ message: "Ride is not available" });
    }

    if (ride.driver.toString() === req.userId) {
      return res
        .status(400)
        .json({ message: "You cannot request your own ride" });
    }

    const user = await User.findById(req.userId);
    if (ride.womenOnly && user.gender !== "female") {
      return res.status(403).json({ message: "This ride is women-only" });
    }

    const existingRequest = await RideRequest.findOne({
      ride: ride._id,
      passenger: req.userId,
      status: "pending",
    });
    if (existingRequest) {
      return res
        .status(400)
        .json({ message: "You already requested this ride" });
    }

    const { pickupPoint } = req.body;
    const request = new RideRequest({
      ride: ride._id,
      passenger: req.userId,
      pickupPoint,
    });

    await request.save();
    res.status(201).json({ message: "Ride request sent", request });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

app.get("/api/rides/:rideId/requests", auth, async (req, res) => {
  try {
    const ride = await Ride.findById(req.params.rideId);
    if (!ride) {
      return res.status(404).json({ message: "Ride not found" });
    }

    if (ride.driver.toString() !== req.userId) {
      return res.status(403).json({ message: "Not your ride" });
    }

    const requests = await RideRequest.find({
      ride: ride._id,
      status: "pending",
    }).populate("passenger", "name gender");

    res.json(requests);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

app.post("/api/requests/:requestId/accept", auth, async (req, res) => {
  try {
    const request = await RideRequest.findById(req.params.requestId).populate(
      "ride",
    );
    if (!request || request.status !== "pending") {
      return res.status(400).json({ message: "Request is not available" });
    }

    const ride = request.ride;
    if (ride.driver.toString() !== req.userId) {
      return res.status(403).json({ message: "Not your ride" });
    }
    if (ride.status !== "open") {
      return res.status(400).json({ message: "Ride is already closed" });
    }

    const alreadyMatched = await Ride.findOne({
      passenger: request.passenger,
      status: { $in: ["matched", "in_progress"] },
    });
    if (alreadyMatched) {
      return res
        .status(400)
        .json({ message: "Passenger is already matched with another driver" });
    }

    request.status = "accepted";
    await request.save();

    ride.status = "matched";
    ride.passenger = request.passenger;
    await ride.save();

    await RideRequest.updateMany(
      {
        passenger: request.passenger,
        _id: { $ne: request._id },
        status: "pending",
      },
      { status: "cancelled" },
    );

    await RideRequest.updateMany(
      { ride: ride._id, _id: { $ne: request._id }, status: "pending" },
      { status: "declined" },
    );

    res.json({ message: "Ride matched!", ride });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

app.patch("/api/rides/:rideId/start", auth, async (req, res) => {
  try {
    const ride = await Ride.findById(req.params.rideId);
    if (!ride || ride.status !== "matched") {
      return res.status(400).json({ message: "Ride is not ready to start" });
    }

    const isDriver = ride.driver.toString() === req.userId;
    const isPassenger = ride.passenger.toString() === req.userId;
    if (!isDriver && !isPassenger) {
      return res.status(403).json({ message: "Not part of this ride" });
    }

    ride.status = "in_progress";
    await ride.save();
    res.json({ message: "Ride started", ride });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

app.patch("/api/rides/:rideId/complete", auth, async (req, res) => {
  try {
    const ride = await Ride.findById(req.params.rideId);
    if (!ride || ride.status !== "in_progress") {
      return res.status(400).json({ message: "Ride is not in progress" });
    }

    const isDriver = ride.driver.toString() === req.userId;
    const isPassenger = ride.passenger.toString() === req.userId;
    if (!isDriver && !isPassenger) {
      return res.status(403).json({ message: "Not part of this ride" });
    }

    ride.status = "completed";
    await ride.save();
    res.json({ message: "Ride completed", ride });
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

app.listen(5000, () => {
  console.log("Server started on port 5000");
});
