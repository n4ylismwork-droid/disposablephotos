const express = require("express");
const helmet = require("helmet");
const morgan = require("morgan");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

app.use(morgan("tiny"));

app.use(express.json({ limit: "18mb" }));

app.use(express.static(path.join(__dirname, "public")));

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    message: "Photobooth server is running",
    storage: "Browser IndexedDB"
  });
});

// Main website
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Start server
app.listen(PORT, () => {
  console.log(`Photobooth berjalan di port ${PORT}`);
});
