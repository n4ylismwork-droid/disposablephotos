require("dotenv").config();
const http = require("http");
const { google } = require("googleapis");

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = process.env;
if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
  console.error("Sila isi GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET dan GOOGLE_REDIRECT_URI dalam .env dahulu.");
  process.exit(1);
}
const redirect = new URL(GOOGLE_REDIRECT_URI);
const port = Number(redirect.port || 80);
const oauth = new google.auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI);
const authUrl = oauth.generateAuthUrl({
  access_type: "offline",
  prompt: "consent",
  scope: ["https://www.googleapis.com/auth/drive.file"]
});
const server = http.createServer(async (req, res) => {
  const incoming = new URL(req.url, GOOGLE_REDIRECT_URI);
  if (incoming.pathname !== redirect.pathname) {
    res.writeHead(404); res.end("Not found"); return;
  }
  const code = incoming.searchParams.get("code");
  if (!code) {
    res.writeHead(400, {"Content-Type":"text/plain; charset=utf-8"});
    res.end("Authorization code tidak diterima. Sila cuba semula."); return;
  }
  try {
    const { tokens } = await oauth.getToken(code);
    res.writeHead(200, {"Content-Type":"text/html; charset=utf-8"});
    res.end("<h2>Google Drive berjaya disambungkan.</h2><p>Anda boleh tutup tab ini dan salin refresh token daripada terminal.</p>");
    console.log("\\nRefresh token (simpan secara rahsia dalam .env):\\n" + (tokens.refresh_token || "Tiada refresh token dipulangkan. Revoke akses app dan cuba semula."));
  } catch (e) {
    res.writeHead(500, {"Content-Type":"text/plain; charset=utf-8"}); res.end("Gagal mendapatkan token.");
    console.error("Gagal mendapatkan token:", e.message);
  } finally { server.close(); }
});
server.listen(port, () => {
  console.log("\\nBuka URL ini dan benarkan akses Google Drive:\\n\\n" + authUrl + "\\n");
  console.log("Menunggu callback pada " + GOOGLE_REDIRECT_URI);
});
