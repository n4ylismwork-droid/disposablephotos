
const $ = id => document.getElementById(id);

const video = $("video");
const canvas = $("captureCanvas");
const ctx = canvas.getContext("2d");

let stream = null;
let layout = "single";
let filter = "natural";
let shots = [];
let finalBlob = null;
let finalUrl = null;
let pendingAutoUpload = false;
let isUploading = false;
let galleryUrls = [];

const DB_NAME = "PhotoboothLocal";
const STORE_NAME = "photos";

const filterCss = {
  natural: "none",
  bw: "grayscale(1) contrast(1.08)",
  cream: "sepia(.18) saturate(.82) brightness(1.05)",
  warm: "sepia(.28) saturate(1.25) hue-rotate(-8deg) contrast(1.03)",
  rose: "sepia(.12) saturate(1.18) hue-rotate(326deg) brightness(1.03)",
  vintage: "sepia(.35) saturate(.78) contrast(.92) brightness(1.04)",
  cool: "saturate(.85) hue-rotate(8deg) contrast(1.03)",
  fade: "saturate(.72) contrast(.86) brightness(1.08)"
};

function showMessage(text, error = false) {
  $("message").textContent = text;
  $("message").classList.toggle("error", error);
}

// Local browser database
function openPhotoDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("Browser tidak menyokong simpanan gambar."));
      return;
    }

    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function updatePreview(blob) {
  if (finalUrl) URL.revokeObjectURL(finalUrl);

  finalBlob = blob;
  finalUrl = URL.createObjectURL(blob);

  $("previewImage").src = finalUrl;
  $("previewImage").hidden = false;
  $("previewEmpty").hidden = true;

  $("download").disabled = false;
  $("saveDrive").disabled = false;

  if (pendingAutoUpload) {
    pendingAutoUpload = false;
    uploadToDrive();
  }
}

function applyVideoFilter() {
  video.style.filter = filterCss[filter] || "none";
}

// Filter selection
document.querySelectorAll(".filter").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".filter").forEach(x =>
      x.classList.remove("active")
    );

    btn.classList.add("active");
    filter = btn.dataset.filter;
    applyVideoFilter();

    if (shots.length) renderOutput();
  });
});

// Layout selection
document.querySelectorAll(".choice").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".choice").forEach(x =>
      x.classList.remove("active")
    );

    btn.classList.add("active");
    layout = btn.dataset.layout;

    shots = [];
    finalBlob = null;
    pendingAutoUpload = false;

    if (finalUrl) URL.revokeObjectURL(finalUrl);
    finalUrl = null;

    $("previewImage").hidden = true;
    $("previewEmpty").hidden = false;
    $("download").disabled = true;
    $("saveDrive").disabled = true;

    showMessage(
      layout === "strip"
        ? "Photo strip dipilih. Ambil 3 gambar untuk melengkapkan strip."
        : "Single photo dipilih."
    );
  });
});

// Start camera
$("startCamera").addEventListener("click", async () => {
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Kamera memerlukan laman HTTPS atau localhost.");
    }

    if (stream) {
      stream.getTracks().forEach(track => track.stop());
    }

    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user",
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      },
      audio: false
    });

    video.srcObject = stream;
    video.classList.add("active");

    $("cameraPlaceholder").hidden = true;
    $("cameraStatus").textContent = "CAMERA READY";
    $("takePhoto").disabled = false;
    $("retake").disabled = false;
    $("startCamera").textContent = "Camera ready";

    applyVideoFilter();

  } catch (e) {
    showMessage(
      e.message || "Tidak dapat mengakses kamera. Sila benarkan permission.",
      true
    );
  }
});

// Countdown
async function countdown() {
  const el = $("countdown");
  el.style.display = "block";

  for (let n = 3; n > 0; n--) {
    el.textContent = n;
    await new Promise(resolve => setTimeout(resolve, 700));
  }

  el.textContent = "✳";
  await new Promise(resolve => setTimeout(resolve, 250));

  el.style.display = "none";
}

// Take photo
$("takePhoto").addEventListener("click", async () => {
  if (!stream) return;

  $("takePhoto").disabled = true;

  try {
    await countdown();

    const w = video.videoWidth;
    const h = video.videoHeight;

    if (!w || !h) throw new Error("Kamera belum bersedia.");

    const shot = document.createElement("canvas");
    shot.width = w;
    shot.height = h;

    const c = shot.getContext("2d");

    c.translate(w, 0);
    c.scale(-1, 1);
    c.filter = filterCss[filter] || "none";
    c.drawImage(video, 0, 0, w, h);
    c.filter = "none";

    shots.push(shot);

    if (layout === "single") {
      shots = shots.slice(-1);
      pendingAutoUpload = true;

      renderOutput();

      showMessage("Photo captured. Saving memory on this device…");

    } else if (shots.length >= 3) {
      shots = shots.slice(-3);
      pendingAutoUpload = true;

      renderOutput();

      showMessage("Your 3-photo strip is ready. Saving memory…");

    } else {
      showMessage(
        `Photo ${shots.length} of 3 captured. Take ${3 - shots.length} more.`
      );
    }

  } catch (e) {
    showMessage(e.message || "Tidak dapat mengambil gambar.", true);
  } finally {
    $("takePhoto").disabled = false;
  }
});

// Retake
$("retake").addEventListener("click", () => {
  shots = [];
  finalBlob = null;
  pendingAutoUpload = false;

  if (finalUrl) URL.revokeObjectURL(finalUrl);
  finalUrl = null;

  $("previewImage").hidden = true;
  $("previewEmpty").hidden = false;
  $("download").disabled = true;
  $("saveDrive").disabled = true;

  showMessage("Ready for a fresh set of photos.");
});

// Render final photo
function renderOutput() {
  if (!shots.length) return;

  const name = $("eventName").value.trim() || "Our Wedding";
  const date = $("eventDate").value;

  const strip = layout === "strip";
  const margin = strip ? 42 : 48;
  const gap = strip ? 18 : 0;

  const photoW = strip ? 540 : 900;
  const photoH = strip ? 360 : 1125;

  const width = photoW + margin * 2;
  const height = strip
    ? margin * 2 + photoH * 3 + gap * 2 + 150
    : photoH + margin * 2 + 125;

  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;

  const c = out.getContext("2d");

  c.fillStyle = "#f8f4ed";
  c.fillRect(0, 0, width, height);

  c.strokeStyle = "#c7b18c";
  c.lineWidth = 2;
  c.strokeRect(18, 18, width - 36, height - 36);

  c.strokeStyle = "#dfd2bd";
  c.lineWidth = 1;
  c.strokeRect(25, 25, width - 50, height - 50);

  const count = strip ? 3 : 1;

  for (let i = 0; i < count; i++) {
    const shot = shots[strip ? i : shots.length - 1];
    const y = margin + i * (photoH + gap);

    c.save();
    c.filter = filterCss[filter] || "none";

    const scale = Math.max(
      photoW / shot.width,
      photoH / shot.height
    );

    const sw = photoW / scale;
    const sh = photoH / scale;

    c.drawImage(
      shot,
      (shot.width - sw) / 2,
      (shot.height - sh) / 2,
      sw,
      sh,
      margin,
      y,
      photoW,
      photoH
    );

    c.restore();
  }

  c.textAlign = "center";
  c.fillStyle = "#75654f";
  c.font = "italic 34px Georgia";

  c.fillText(name, width / 2, height - (strip ? 83 : 76));

  c.font = "15px Arial";
  c.letterSpacing = "3px";
  c.fillStyle = "#a18d70";

  c.fillText(
    date
      ? new Date(date + "T00:00:00").toLocaleDateString(
          "en-GB",
          {
            day: "numeric",
            month: "long",
            year: "numeric"
          }
        ).toUpperCase()
      : "WITH LOVE, ALWAYS",
    width / 2,
    height - (strip ? 48 : 42)
  );

  out.toBlob(blob => {
    if (blob) updatePreview(blob);
    else showMessage("Gagal menghasilkan gambar.", true);
  }, "image/jpeg", 0.93);
}

// Download photo
$("download").addEventListener("click", () => {
  if (!finalBlob || !finalUrl) return;

  const a = document.createElement("a");
  a.href = finalUrl;

  const safe = ($("eventName").value || "wedding")
    .replace(/[^a-z0-9-_]/gi, "_");

  a.download = `${safe}-photobooth.jpg`;
  a.click();
});

// Save photo locally instead of Google Drive
async function uploadToDrive() {
  if (!finalBlob || isUploading) return;

  isUploading = true;
  $("saveDrive").disabled = true;
  $("saveDrive").textContent = "Saving memory…";

  try {
    const db = await openPhotoDB();

    const photo = {
      id: Date.now().toString() + "-" +
          Math.random().toString(36).slice(2),
      image: finalBlob,
      eventName: $("eventName").value.trim() || "Our Wedding",
      eventDate: $("eventDate").value || "",
      createdTime: new Date().toISOString()
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");

      tx.objectStore(STORE_NAME).add(photo);

      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    db.close();

    showMessage("Your photo has been saved on this device. Thank you!");

    await loadGallery();

  } catch (e) {
    showMessage(
      "Unable to save photo: " + e.message +
      ". You can still download your photo.",
      true
    );
  } finally {
    isUploading = false;
    $("saveDrive").disabled = false;
    $("saveDrive").innerHTML = 'Save memory <span>↗</span>';
  }
}

$("saveDrive").addEventListener("click", uploadToDrive);

// Load local gallery
async function loadGallery() {
  galleryUrls.forEach(url => URL.revokeObjectURL(url));
  galleryUrls = [];

  $("galleryGrid").innerHTML =
    '<div class="gallery-empty">Loading memories…</div>';

  try {
    const db = await openPhotoDB();

    const photos = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).getAll();

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    db.close();

    const eventName = $("eventName").value.trim().toLowerCase();
    const eventDate = $("eventDate").value;

    const filtered = photos
      .filter(p =>
        (!eventName || p.eventName.toLowerCase() === eventName) &&
        (!eventDate || p.eventDate === eventDate)
      )
      .sort((a, b) =>
        new Date(b.createdTime) - new Date(a.createdTime)
      );

    $("galleryCount").textContent =
      `${filtered.length} ${
        filtered.length === 1 ? "memory" : "memories"
      }`;

    $("galleryGrid").innerHTML = "";

    if (!filtered.length) {
      $("galleryGrid").innerHTML =
        '<div class="gallery-empty">No photos saved on this device yet.</div>';
      return;
    }

    filtered.forEach(p => {
      const card = document.createElement("article");
      card.className = "gallery-item";

      const img = document.createElement("img");
      img.loading = "lazy";
      img.src = URL.createObjectURL(p.image);
      img.alt = "Wedding memory";

      galleryUrls.push(img.src);

      const caption = document.createElement("p");
      caption.textContent =
        new Date(p.createdTime).toLocaleString();

      card.append(img, caption);
      $("galleryGrid").append(card);
    });

  } catch (e) {
    $("galleryGrid").innerHTML =
      '<div class="gallery-empty">Gallery unavailable. Please check your browser storage settings.</div>';
  }
}

// Gallery controls
$("refreshGallery").addEventListener("click", loadGallery);

$("eventName").addEventListener("change", loadGallery);
$("eventDate").addEventListener("change", loadGallery);

// URL event details
const params = new URLSearchParams(window.location.search);

if (params.get("name")) {
  $("eventName").value = params.get("name").slice(0, 50);
}

if (params.get("date") &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.get("date"))) {
  $("eventDate").value = params.get("date");
} else {
  $("eventDate").value = new Date().toISOString().slice(0, 10);
}

// Initial gallery
loadGallery();

// Stop camera when leaving page
window.addEventListener("beforeunload", () => {
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
  }

  if (finalUrl) URL.revokeObjectURL(finalUrl);

  galleryUrls.forEach(url => URL.revokeObjectURL(url));
});
