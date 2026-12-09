const express = require("express");
const mongoose = require("mongoose");
const app = express();

mongoose
  .connect("mongodb://127.0.0.1:27017/humsafar")
  .then(() => console.log("MongoDB connected"))
  .catch((error) => console.log("MongoDB error", error));

app.get("/", (req, res) => {
  res.send("Humsafar server is running");
});

app.listen(5000, () => {
  console.log("Server is running on port 5000");
});
