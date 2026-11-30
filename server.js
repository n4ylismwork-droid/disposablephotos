require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const morgan = require("morgan");
const path = require("path");
const { google } = require("googleapis");

const app = express();
const PORT = process.env.PORT || 3000;
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(morgan("tiny"));
app.use(express.json({ limit: "18mb" }));
app.use(express.static(path.join(__dirname, "public")));

const required = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI", "GOOGLE_REFRESH_TOKEN"];
function driveClient() {
  const missing = required.filter(k => !process.env[k]);
  if (missing.length) throw new Error("Google Drive belum dikonfigurasi. Sila lengkapkan .env: " + missing.join(", "));
  const auth = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
  auth.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
  return google.drive({ version: "v3", auth });
}

let cachedFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID || "";
async function getFolderId(drive) {
  if (cachedFolderId) return cachedFolderId;
  const created = await drive.files.create({
    requestBody: { name: "Wedding Photobooth Memories", mimeType: "application/vnd.google-apps.folder" },
    fields: "id"
  });
  cachedFolderId = created.data.id;
  console.log("Created Drive folder:", cachedFolderId);
  return cachedFolderId;
}

app.get("/api/health", (_req, res) => {
  const configured = required.every(k => !!process.env[k]);
  res.json({ ok: true, driveConfigured: configured });
});

app.post("/api/photos", async (req, res) => {
  try {
    const { image, eventName, eventDate, layout, filter } = req.body || {};
    if (!image || !image.startsWith("data:image/")) return res.status(400).json({ error: "Imej tidak sah." });
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(image)) return res.status(400).json({ error: "Format imej tidak disokong." });
    const match = image.match(/^data:image\/(png|jpeg|webp);base64,(.+)$/);
    const mime = "image/" + match[1];
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.length > 12 * 1024 * 1024) return res.status(413).json({ error: "Saiz gambar melebihi 12MB." });

    const safe = s => String(s || "").replace(/[^\p{L}\p{N}_ -]/gu, "").trim().slice(0, 60) || "Wedding";
    const event = safe(eventName);
    const date = safe(eventDate);
    const filename = `${event}_${date}_${Date.now()}.${match[1]}`;
    const drive = driveClient();
    const folderId = await getFolderId(drive);
    const eventKey = `${event.toLowerCase()}_${date.toLowerCase()}`;
    const uploaded = await drive.files.create({
      requestBody: {
        name: filename,
        mimeType: mime,
        parents: [folderId],
        description: `Wedding photobooth | Event: ${event} | Date: ${date} | Layout: ${layout || "single"} | Filter: ${filter || "natural"}`,
        appProperties: { eventKey, eventName: event, eventDate: date, layout: layout || "single", filter: filter || "natural" }
      },
      media: { mimeType: mime, body: require("stream").Readable.from(buffer) },
      fields: "id,name,webViewLink,createdTime,thumbnailLink"
    });
    res.json({ ok: true, photo: { id: uploaded.data.id, name: uploaded.data.name, url: uploaded.data.webViewLink, createdTime: uploaded.data.createdTime } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "Gagal menyimpan gambar ke Google Drive." });
  }
});

app.get("/api/photos", async (req, res) => {
  try {
    const drive = driveClient();
    const folderId = await getFolderId(drive);
    const eventName = String(req.query.eventName || "").trim().toLowerCase();
    const eventDate = String(req.query.eventDate || "").trim().toLowerCase();
    const eventKey = `${eventName}_${eventDate}`;
    const result = await drive.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      pageSize: 100,
      orderBy: "createdTime desc",
      fields: "files(id,name,mimeType,createdTime,webViewLink,thumbnailLink,appProperties)"
    });
    const photos = (result.data.files || [])
      .filter(f => !eventName || !eventDate || (f.appProperties && f.appProperties.eventKey === eventKey))
      .map(f => ({ id: f.id, name: f.name, createdTime: f.createdTime, url: f.webViewLink,
        thumbnail: `https://drive.google.com/thumbnail?id=${f.id}&sz=w800` }));
    res.json({ ok: true, photos });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "Tidak dapat memuatkan galeri." });
  }
});

// Serve images through the server so the gallery can show private Drive files.
app.get("/api/photos/:id/image", async (req, res) => {
  try {
    const drive = driveClient();
    const response = await drive.files.get({ fileId: req.params.id, alt: "media" }, { responseType: "stream" });
    res.setHeader("Content-Type", response.headers["content-type"] || "image/jpeg");
    response.data.pipe(res);
  } catch (err) {
    res.status(404).send("Gambar tidak ditemui.");
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log(`Photobooth berjalan di http://localhost:${PORT}`));
