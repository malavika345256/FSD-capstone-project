<<<<<<< HEAD
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const nodemailer = require("nodemailer");
const dotenv = require("dotenv");

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

/* 🟢 CONNECT MONGODB */
mongoose.connect("mongodb://127.0.0.1:27017/lostfound")
  .then(() => console.log("✅ MongoDB connected"))
  .catch(err => console.log("❌ DB Error:", err));

/* 🟢 SCHEMA */
const itemSchema = new mongoose.Schema({
  name: String,          // 👤 person name
  phone: String,         // 📞 phone number
  email: String,         // 📧 email
  item: String,          // 📦 item name
  category: String,
  description: String,   // 📝 description
  location: String,
  date: String,
  type: String,          // "lost" or "found"
  status: {
    type: String,
    default: "pending"
  },
  reward: {
    type: Number,
    default: 0
  }
});

const Item = mongoose.model("Item", itemSchema);

/* 🟢 ROUTES */

// 🔹 Test route
app.get("/", (req, res) => {
  res.send("🚀 Server running successfully");
});

// 🔹 Add item + match check
app.post("/add-item", async (req, res) => {
  try {

    console.log("📩 RECEIVED DATA:", req.body); // 🔥 DEBUG

    if (!req.body.phone || !req.body.item) {
      return res.status(400).json({ status: "ERROR", message: "Phone and item are required." });
    }

    if (!req.body.date) {
      req.body.date = new Date().toLocaleDateString();
    }

    if (!req.body.status) {
      req.body.status = "pending";
    }

    // Save new item
    const newItem = new Item(req.body);
    await newItem.save();

    // Find opposite type (lost ↔ found)
    const oppositeType = req.body.type === "lost" ? "found" : "lost";

    // Smart match logic: same item name OR matching description keywords
    const allOppositeItems = await Item.find({ type: oppositeType });
    let match = null;

    for (const oppositeItem of allOppositeItems) {
      // Check if item names are similar (partial match, case-insensitive)
      const lostItemWords = (req.body.item || "").toLowerCase().split(/\s+/).filter(w => w.length > 2);
      const foundItemWords = (oppositeItem.item || "").toLowerCase().split(/\s+/).filter(w => w.length > 2);
      const itemMatch = lostItemWords.length > 0 && foundItemWords.length > 0 &&
        lostItemWords.some(word => foundItemWords.some(fword => fword.includes(word) || word.includes(fword)));

      // Check if descriptions share keywords (color, model, etc.)
      const lostDescWords = (req.body.description || "").toLowerCase().split(/\s+/).filter(w => w.length > 3);
      const foundDescWords = (oppositeItem.description || "").toLowerCase().split(/\s+/).filter(w => w.length > 3);
      const descMatch = lostDescWords.length > 0 && foundDescWords.length > 0 &&
        lostDescWords.some(word => foundDescWords.some(fword => fword.includes(word) || word.includes(fword)));

      // Match only if item names are similar AND descriptions share keywords
      if (itemMatch && descMatch) {
        match = oppositeItem;
        break;
      }
    }

    if (match) {
      await Item.findByIdAndUpdate(match._id, { status: "matched" });
      await Item.findByIdAndUpdate(newItem._id, { status: "matched" });
      console.log("🎉 MATCH FOUND:", match);
      res.json({ status: "MATCH_FOUND", match: match.toObject(), item: newItem.toObject() });
    } else {
      res.json({ status: "NO_MATCH" });
    }

  } catch (error) {
    console.log("❌ ERROR:", error);
    res.status(500).json({ status: "ERROR", message: "Server error" });
  }
});

// 🔹 Get all items
app.get("/items", async (req, res) => {
  try {
    const data = await Item.find();
    res.json(data);
  } catch (error) {
    console.log("❌ FETCH ERROR:", error);
    res.status(500).json({ error: "Error fetching data" });
  }
});

// 🔹 Send OTP email
app.post("/send-otp", async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: "Email and OTP are required." });
    }

    const transporter = await createTransporter();
    const message = {
      from: process.env.EMAIL_FROM || "no-reply@example.com",
      to: email,
      subject: "Your Admin Login OTP",
      text: `Your OTP code is ${otp}. Use this code to complete admin login.`,
      html: `<p>Your OTP code is <strong>${otp}</strong>.</p><p>Enter it on the login page to finish authentication.</p>`
    };

    const info = await transporter.sendMail(message);
    console.log("📧 OTP email sent:", info.messageId);
    if (info.previewUrl) {
      console.log("🔎 Preview URL:", info.previewUrl);
    }

    res.json({ success: true, previewUrl: info.previewUrl || null });
  } catch (error) {
    console.log("❌ EMAIL SEND ERROR:", error);
    res.status(500).json({ success: false, message: "Unable to send OTP email." });
  }
});

async function createTransporter() {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }

  const testAccount = await nodemailer.createTestAccount();
  return nodemailer.createTransport({
    host: testAccount.smtp.host,
    port: testAccount.smtp.port,
    secure: testAccount.smtp.secure,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
  });
}

// 🔹 Get broken-out lost/found items for dashboard and homepage
app.get("/get-items", async (req, res) => {
  try {
    const items = await Item.find();
    const lostItems = items.filter(item => item.type === "lost");
    const foundItems = items.filter(item => item.type === "found");
    res.json({ lostItems, foundItems });
  } catch (error) {
    console.log("❌ FETCH ERROR:", error);
    res.status(500).json({ error: "Error fetching data" });
  }
});

/* 🟢 START SERVER */
// 🔹 Update item status (admin action)
app.put("/item-status", async (req, res) => {
  try {
    const { ids, status } = req.body;
    if (!ids || !status) {
      return res.status(400).json({ error: "Item ids and status are required." });
    }

    const idArray = Array.isArray(ids) ? ids : [ids];
    const result = await Item.updateMany(
      { _id: { $in: idArray } },
      { status }
    );

    if (result.modifiedCount === 0) {
      return res.status(404).json({ error: "No items updated." });
    }

    res.json({ status: "OK" });
  } catch (error) {
    console.log("❌ STATUS UPDATE ERROR:", error);
    res.status(500).send("Error updating status");
  }
});

app.listen(5000, () => {
  console.log("🚀 Server running on port 5000");
=======
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const nodemailer = require("nodemailer");
const dotenv = require("dotenv");

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

/* 🟢 CONNECT MONGODB */
mongoose.connect("mongodb://127.0.0.1:27017/lostfound")
  .then(() => console.log("✅ MongoDB connected"))
  .catch(err => console.log("❌ DB Error:", err));

/* 🟢 SCHEMA */
const itemSchema = new mongoose.Schema({
  name: String,          // 👤 person name
  phone: String,         // 📞 phone number
  email: String,         // 📧 email
  item: String,          // 📦 item name
  category: String,
  description: String,   // 📝 description
  location: String,
  date: String,
  type: String,          // "lost" or "found"
  status: {
    type: String,
    default: "pending"
  },
  reward: {
    type: Number,
    default: 0
  }
});

const Item = mongoose.model("Item", itemSchema);

/* 🟢 ROUTES */

// 🔹 Test route
app.get("/", (req, res) => {
  res.send("🚀 Server running successfully");
});

// 🔹 Add item + match check
app.post("/add-item", async (req, res) => {
  try {

    console.log("📩 RECEIVED DATA:", req.body); // 🔥 DEBUG

    if (!req.body.phone || !req.body.item) {
      return res.status(400).json({ status: "ERROR", message: "Phone and item are required." });
    }

    if (!req.body.date) {
      req.body.date = new Date().toLocaleDateString();
    }

    if (!req.body.status) {
      req.body.status = "pending";
    }

    // Save new item
    const newItem = new Item(req.body);
    await newItem.save();

    // Find opposite type (lost ↔ found)
    const oppositeType = req.body.type === "lost" ? "found" : "lost";

    // Smart match logic: same item name OR matching description keywords
    const allOppositeItems = await Item.find({ type: oppositeType });
    let match = null;

    for (const oppositeItem of allOppositeItems) {
      // Check if item names are similar (partial match, case-insensitive)
      const lostItemWords = (req.body.item || "").toLowerCase().split(/\s+/).filter(w => w.length > 2);
      const foundItemWords = (oppositeItem.item || "").toLowerCase().split(/\s+/).filter(w => w.length > 2);
      const itemMatch = lostItemWords.length > 0 && foundItemWords.length > 0 &&
        lostItemWords.some(word => foundItemWords.some(fword => fword.includes(word) || word.includes(fword)));

      // Check if descriptions share keywords (color, model, etc.)
      const lostDescWords = (req.body.description || "").toLowerCase().split(/\s+/).filter(w => w.length > 3);
      const foundDescWords = (oppositeItem.description || "").toLowerCase().split(/\s+/).filter(w => w.length > 3);
      const descMatch = lostDescWords.length > 0 && foundDescWords.length > 0 &&
        lostDescWords.some(word => foundDescWords.some(fword => fword.includes(word) || word.includes(fword)));

      // Match only if item names are similar AND descriptions share keywords
      if (itemMatch && descMatch) {
        match = oppositeItem;
        break;
      }
    }

    if (match) {
      await Item.findByIdAndUpdate(match._id, { status: "matched" });
      await Item.findByIdAndUpdate(newItem._id, { status: "matched" });
      console.log("🎉 MATCH FOUND:", match);
      res.json({ status: "MATCH_FOUND", match: match.toObject(), item: newItem.toObject() });
    } else {
      res.json({ status: "NO_MATCH" });
    }

  } catch (error) {
    console.log("❌ ERROR:", error);
    res.status(500).json({ status: "ERROR", message: "Server error" });
  }
});

// 🔹 Get all items
app.get("/items", async (req, res) => {
  try {
    const data = await Item.find();
    res.json(data);
  } catch (error) {
    console.log("❌ FETCH ERROR:", error);
    res.status(500).json({ error: "Error fetching data" });
  }
});

// 🔹 Send OTP email
app.post("/send-otp", async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: "Email and OTP are required." });
    }

    const transporter = await createTransporter();
    const message = {
      from: process.env.EMAIL_FROM || "no-reply@example.com",
      to: email,
      subject: "Your Admin Login OTP",
      text: `Your OTP code is ${otp}. Use this code to complete admin login.`,
      html: `<p>Your OTP code is <strong>${otp}</strong>.</p><p>Enter it on the login page to finish authentication.</p>`
    };

    const info = await transporter.sendMail(message);
    console.log("📧 OTP email sent:", info.messageId);
    if (info.previewUrl) {
      console.log("🔎 Preview URL:", info.previewUrl);
    }

    res.json({ success: true, previewUrl: info.previewUrl || null });
  } catch (error) {
    console.log("❌ EMAIL SEND ERROR:", error);
    res.status(500).json({ success: false, message: "Unable to send OTP email." });
  }
});

async function createTransporter() {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }

  const testAccount = await nodemailer.createTestAccount();
  return nodemailer.createTransport({
    host: testAccount.smtp.host,
    port: testAccount.smtp.port,
    secure: testAccount.smtp.secure,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
  });
}

// 🔹 Get broken-out lost/found items for dashboard and homepage
app.get("/get-items", async (req, res) => {
  try {
    const items = await Item.find();
    const lostItems = items.filter(item => item.type === "lost");
    const foundItems = items.filter(item => item.type === "found");
    res.json({ lostItems, foundItems });
  } catch (error) {
    console.log("❌ FETCH ERROR:", error);
    res.status(500).json({ error: "Error fetching data" });
  }
});

/* 🟢 START SERVER */
// 🔹 Update item status (admin action)
app.put("/item-status", async (req, res) => {
  try {
    const { ids, status } = req.body;
    if (!ids || !status) {
      return res.status(400).json({ error: "Item ids and status are required." });
    }

    const idArray = Array.isArray(ids) ? ids : [ids];
    const result = await Item.updateMany(
      { _id: { $in: idArray } },
      { status }
    );

    if (result.modifiedCount === 0) {
      return res.status(404).json({ error: "No items updated." });
    }

    res.json({ status: "OK" });
  } catch (error) {
    console.log("❌ STATUS UPDATE ERROR:", error);
    res.status(500).send("Error updating status");
  }
});

app.listen(5000, () => {
  console.log("🚀 Server running on port 5000");
>>>>>>> 19b386082d2c2d3c89dd9dba694661560e8367b0
});