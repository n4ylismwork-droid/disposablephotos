# Wedding Photobooth — Panduan pemasangan

Aplikasi web photobooth untuk tetamu menggunakan telefon masing-masing melalui pautan/QR code. Ada kamera, countdown, filter, mod single photo / photo strip, download dan galeri yang disimpan ke Google Drive.

## Keperluan
- Node.js 18 atau lebih baharu
- Akaun Google untuk menyimpan gambar
- Projek Google Cloud dengan Google Drive API diaktifkan
- OAuth 2.0 Client ID jenis **Web application**

## 1. Pasang aplikasi
```bash
npm install
cp .env.example .env
```
Buka `.env` dan masukkan OAuth Client ID dan Client Secret. Untuk ujian set:
`GOOGLE_REDIRECT_URI=http://localhost:3000/oauth2callback`

Dalam Google Cloud Console:
1. Create/select project.
2. Enable **Google Drive API**.
3. Configure OAuth consent screen. Tambah akaun Google anda sebagai test user jika aplikasi masih dalam Testing.
4. Create OAuth Client ID → Web application.
5. Tambah `http://localhost:3000/oauth2callback` sebagai Authorized redirect URI.
6. Salin Client ID dan Client Secret ke `.env`.

## 2. Dapatkan refresh token
```bash
npm run setup-google
```
Skrip akan membuka arahan URL. Pastikan port 3000 tersedia. Buka URL itu, log masuk dengan akaun Google pemilik folder dan benarkan akses. Browser akan kembali ke komputer anda dan terminal akan memaparkan refresh token. Salin token itu ke `.env` sebagai `GOOGLE_REFRESH_TOKEN`.

**Keselamatan:** Jangan kongsi `.env`, Client Secret atau refresh token. Jangan commit fail `.env` ke GitHub. Untuk production, gunakan HTTPS dan simpan secret dalam environment variables hosting.

## 3. Jalankan
```bash
npm start
```
Buka `http://localhost:3000`. Kamera hanya berfungsi pada `localhost` atau laman HTTPS. Untuk ujian telefon, deploy ke hosting HTTPS seperti Render, Railway atau VPS; masukkan semua pembolehubah `.env` di bahagian Environment Variables hosting.

## 4. Penggunaan
- Masukkan nama majlis dan tarikh. Untuk pautan khusus majlis, gunakan `https://domain-anda/?name=Aina%20%26%20Hakim&date=2026-12-20` (tukar nama/tarikh mengikut majlis).
- Pilih Single atau Photo Strip.
- Benarkan akses kamera.
- Pilih filter, ambil gambar, kemudian download.
- Selepas foto Single atau set Photo Strip lengkap, gambar akan dimuat naik secara automatik ke Google Drive. Butang **Save to wedding gallery** disediakan untuk cuba semula jika upload gagal.
- Galeri boleh ditapis mengikut nama majlis dan tarikh.

Aplikasi akan mencipta folder `Wedding Photobooth Memories` dalam Google Drive jika `GOOGLE_DRIVE_FOLDER_ID` tidak diisi. Jika mahu folder khas sedia ada, buka folder itu di Drive dan salin ID daripada URL ke `.env`.

## Nota penting
- Browser mesti meminta izin kamera daripada setiap tetamu.
- Gambar dimuat naik automatik selepas tetamu mengambil gambar (Single) atau melengkapkan 3 foto (Photo Strip). Letakkan notis persetujuan yang jelas sebelum penggunaan awam.
- Galeri memaparkan gambar dalam folder Drive yang sama. Had senarai semasa ialah 100 gambar terkini.
- OAuth consent screen dalam mod Testing mungkin memerlukan akaun pemilik ditambah sebagai test user dan token boleh luput mengikut polisi Google. Untuk penggunaan awam/komersial, lengkapkan proses publishing/verification yang sesuai.
- Untuk majlis sebenar, letakkan notis privasi ringkas dan dapatkan persetujuan tetamu sebelum menyimpan atau memaparkan gambar.
