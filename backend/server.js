const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("./models/User");
const jwt = require("jsonwebtoken");
const auth = require("./middleware/auth");
const Ride = require("./models/Ride");
const app = express();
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

app.listen(5000, () => {
  console.log("Server started on port 5000");
});
