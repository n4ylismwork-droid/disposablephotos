const $ = id => document.getElementById(id);

const video = $("video");

let stream = null;
let layout = "single";
let filter = "natural";
let shots = [];
let finalBlob = null;
let finalUrl = null;
let isSaving = false;
let isCapturing = false;
let galleryLoadId = 0;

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

// =====================================
// LOCAL DATABASE
// =====================================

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

// Tukar Blob kepada data URL (base64)
function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);

    reader.readAsDataURL(blob);
  });
}

// =====================================
// PREVIEW
// =====================================

function updatePreview(blob) {
  if (!blob || blob.size === 0) {
    showMessage("Gambar tidak sah atau kosong.", true);
    return;
  }

  if (finalUrl) {
    URL.revokeObjectURL(finalUrl);
  }

  finalBlob = blob;
  finalUrl = URL.createObjectURL(blob);

  $("previewImage").src = finalUrl;
  $("previewImage").hidden = false;
  $("previewEmpty").hidden = true;

  $("download").disabled = false;
  $("saveDrive").disabled = isSaving;
}

function clearPhotos() {
  shots = [];
  finalBlob = null;

  if (finalUrl) {
    URL.revokeObjectURL(finalUrl);
  }

  finalUrl = null;

  $("previewImage").removeAttribute("src");
  $("previewImage").hidden = true;
  $("previewEmpty").hidden = false;
  $("download").disabled = true;
  $("saveDrive").disabled = true;
}

function applyVideoFilter() {
  video.style.filter = filterCss[filter] || "none";
}

// =====================================
// FILTER SELECTION
// =====================================

document.querySelectorAll(".filter").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".filter").forEach(x =>
      x.classList.remove("active")
    );

    btn.classList.add("active");
    filter = btn.dataset.filter;
    applyVideoFilter();

    // Render semula hanya jika gambar sudah cukup
    const needed = layout === "strip" ? 3 : 1;

    if (shots.length >= needed) {
      renderOutput().catch(e => showMessage(e.message, true));
    }
  });
});

// =====================================
// LAYOUT SELECTION
// =====================================

document.querySelectorAll(".choice").forEach(btn => {
  btn.addEventListener("click", () => {
    if (isCapturing) return;

    document.querySelectorAll(".choice").forEach(x =>
      x.classList.remove("active")
    );

    btn.classList.add("active");
    layout = btn.dataset.layout;
    clearPhotos();

    showMessage(
      layout === "strip"
        ? "Photo strip dipilih. Ambil 3 gambar untuk melengkapkan strip."
        : "Single photo dipilih."
    );
  });
});

// =====================================
// START CAMERA
// =====================================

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
    await video.play();

    await new Promise((resolve, reject) => {
      if (video.videoWidth && video.videoHeight) {
        resolve();
        return;
      }

      video.addEventListener("loadedmetadata", resolve, { once: true });
      video.addEventListener("error", reject, { once: true });
    });

    video.classList.add("active");

    $("cameraPlaceholder").hidden = true;
    $("cameraStatus").textContent = "CAMERA READY";
    $("takePhoto").disabled = false;
    $("retake").disabled = false;
    $("startCamera").textContent = "Camera ready";

    applyVideoFilter();
    showMessage("Camera ready. Smile!");

  } catch (e) {
    console.error("Camera error:", e);
    showMessage(e.message || "Tidak dapat mengakses kamera.", true);
  }
});

// =====================================
// COUNTDOWN
// =====================================

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function countdown() {
  const el = $("countdown");

  el.style.display = "block";

  for (let n = 3; n > 0; n--) {
    el.textContent = n;
    await wait(700);
  }

  el.textContent = "✳";
  await wait(250);

  el.style.display = "none";
}

// =====================================
// TAKE PHOTO
// =====================================

$("takePhoto").addEventListener("click", async () => {
  if (!stream || isCapturing) return;

  isCapturing = true;
  $("takePhoto").disabled = true;
  $("retake").disabled = true;

  try {
    await countdown();

    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      throw new Error("Kamera belum bersedia. Cuba lagi.");
    }

    const w = video.videoWidth;
    const h = video.videoHeight;

    if (!w || !h) {
      throw new Error("Saiz kamera tidak dapat dibaca.");
    }

    const shot = document.createElement("canvas");

    shot.width = w;
    shot.height = h;

    const c = shot.getContext("2d");

    if (!c) {
      throw new Error("Tidak dapat membuka canvas kamera.");
    }

    // Cerminkan gambar. Filter dikenakan dalam renderOutput() sahaja.
    c.translate(w, 0);
    c.scale(-1, 1);
    c.drawImage(video, 0, 0, w, h);

    // Strip yang sudah lengkap: mula set baharu
    if (layout === "single" || shots.length >= 3) {
      clearPhotos();
    }

    shots.push(shot);

    if (layout === "single") {
      await renderOutput();
      showMessage("Photo captured successfully!");

    } else if (shots.length === 3) {
      await renderOutput();
      showMessage("Your 3-photo strip is ready!");

    } else {
      showMessage(
        `Photo ${shots.length} of 3 captured. Take ${3 - shots.length} more.`
      );
    }

  } catch (e) {
    console.error("Capture error:", e);
    showMessage(e.message || "Gagal mengambil gambar.", true);

  } finally {
    isCapturing = false;
    $("takePhoto").disabled = false;
    $("retake").disabled = false;
  }
});

// =====================================
// RETAKE
// =====================================

$("retake").addEventListener("click", () => {
  clearPhotos();
  showMessage("Ready for a fresh set of photos.");
});

// =====================================
// RENDER FINAL PHOTO
// =====================================

function renderOutput() {
  return new Promise((resolve, reject) => {
    try {
      const strip = layout === "strip";
      const count = strip ? 3 : 1;

      if (shots.length < count) {
        throw new Error(
          strip
            ? "Sila ambil 3 gambar untuk photo strip."
            : "Tiada gambar untuk diproses."
        );
      }

      const name = $("eventName").value.trim() || "Our Wedding";
      const date = $("eventDate").value;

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

      if (!c) {
        throw new Error("Canvas tidak dapat dibuka.");
      }

      c.fillStyle = "#f8f4ed";
      c.fillRect(0, 0, width, height);

      c.strokeStyle = "#c7b18c";
      c.lineWidth = 2;
      c.strokeRect(18, 18, width - 36, height - 36);

      c.strokeStyle = "#dfd2bd";
      c.lineWidth = 1;
      c.strokeRect(25, 25, width - 50, height - 50);

      for (let i = 0; i < count; i++) {
        const shot = shots[i];

        if (!shot || !shot.width || !shot.height) {
          throw new Error("Gambar tidak sah.");
        }

        const y = margin + i * (photoH + gap);
        const scale = Math.max(photoW / shot.width, photoH / shot.height);
        const sw = photoW / scale;
        const sh = photoH / scale;

        c.save();
        c.filter = filterCss[filter] || "none";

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

      // Hadkan lebar supaya nama panjang tidak terkeluar
      c.fillText(
        name,
        width / 2,
        height - (strip ? 83 : 76),
        width - 80
      );

      c.font = "15px Arial";
      c.fillStyle = "#a18d70";

      c.fillText(
        date
          ? new Date(date + "T00:00:00")
              .toLocaleDateString("en-GB", {
                day: "numeric",
                month: "long",
                year: "numeric"
              })
              .toUpperCase()
          : "WITH LOVE, ALWAYS",
        width / 2,
        height - (strip ? 48 : 42)
      );

      out.toBlob(blob => {
        if (!blob || blob.size === 0) {
          reject(new Error("Browser gagal menghasilkan gambar JPEG."));
          return;
        }

        updatePreview(blob);
        resolve(blob);
      }, "image/jpeg", 0.93);

    } catch (e) {
      reject(e);
    }
  });
}

// =====================================
// DOWNLOAD PHOTO
// =====================================

$("download").addEventListener("click", () => {
  if (!finalBlob || !finalUrl) return;

  const a = document.createElement("a");

  a.href = finalUrl;

  const safe = ($("eventName").value.trim() || "wedding")
    .replace(/[^a-z0-9-_]/gi, "_");

  a.download = `${safe}-photobooth.jpg`;

  document.body.append(a);
  a.click();
  a.remove();
});

// =====================================
// SAVE PHOTO LOCALLY
// =====================================

async function savePhoto() {
  if (!finalBlob || isSaving) return;

  isSaving = true;

  $("saveDrive").disabled = true;
  $("saveDrive").textContent = "Saving memory…";

  // Ambil maklumat sekarang, sebelum pengguna sempat menukarnya
  const blob = finalBlob;
  const eventName = $("eventName").value.trim() || "Our Wedding";
  const eventDate = $("eventDate").value || "";

  let db;

  try {
    // Tukar gambar sebelum transaction database dibuka
    const imageData = await blobToDataURL(blob);

    db = await openPhotoDB();

    const photo = {
      id:
        Date.now().toString() + "-" +
        Math.random().toString(36).slice(2),
      image: imageData,
      eventName,
      eventDate,
      createdTime: new Date().toISOString()
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");

      tx.objectStore(STORE_NAME).add(photo);

      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    showMessage("Your photo has been saved on this device. Thank you!");

    await loadGallery();

  } catch (e) {
    console.error("Save error:", e);

    showMessage(
      "Unable to save photo: " + (e?.message || "unknown error") +
      ". You can still download your photo.",
      true
    );

  } finally {
    if (db) db.close();

    isSaving = false;
    $("saveDrive").disabled = !finalBlob;
    $("saveDrive").innerHTML = 'Save memory <span>↗</span>';
  }
}

$("saveDrive").addEventListener("click", savePhoto);

// =====================================
// LOAD LOCAL GALLERY
// =====================================

async function createGalleryCard(p) {
  const card = document.createElement("article");
  card.className = "gallery-item";

  const img = document.createElement("img");
  img.alt = "Wedding memory";

  img.onerror = () => {
    console.error("Image failed to load:", p.id, p.image);
    img.alt = "Image unavailable";
  };

  try {
    if (typeof p.image === "string" && p.image.startsWith("data:image/")) {
      img.src = p.image; // rekod baharu
    } else if (p.image instanceof Blob && p.image.size > 0) {
      img.src = await blobToDataURL(p.image); // rekod lama
    } else {
      img.alt = "Image data unavailable";
    }
  } catch (e) {
    console.error("Cannot read image:", p.id, e);
    img.alt = "Image data unavailable";
  }

  const caption = document.createElement("p");
  caption.textContent = new Date(p.createdTime).toLocaleString();

  card.append(img, caption);

  return card;
}

async function loadGallery() {
  // Elak dua panggilan serentak bertindih
  const loadId = ++galleryLoadId;

  $("galleryGrid").innerHTML =
    '<div class="gallery-empty">Loading memories…</div>';

  let db;

  try {
    db = await openPhotoDB();

    const photos = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).getAll();

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    const eventName = $("eventName").value.trim().toLowerCase();
    const eventDate = $("eventDate").value;

    const filtered = photos
      .filter(p =>
        (!eventName ||
          (p.eventName || "").toLowerCase() === eventName) &&
        (!eventDate || p.eventDate === eventDate)
      )
      .sort((a, b) =>
        new Date(b.createdTime) - new Date(a.createdTime)
      );

    const cards = await Promise.all(filtered.map(createGalleryCard));

    if (loadId !== galleryLoadId) return;

    $("galleryCount").textContent =
      `${filtered.length} ${filtered.length === 1 ? "memory" : "memories"}`;

    if (!cards.length) {
      $("galleryGrid").innerHTML =
        '<div class="gallery-empty">No photos saved on this device yet.</div>';
      return;
    }

    $("galleryGrid").replaceChildren(...cards);

  } catch (e) {
    console.error("Gallery error:", e);

    if (loadId !== galleryLoadId) return;

    $("galleryGrid").innerHTML =
      '<div class="gallery-empty">Gallery unavailable. Please check your browser storage settings.</div>';

  } finally {
    if (db) db.close();
  }
}

// =====================================
// GALLERY CONTROLS
// =====================================

$("refreshGallery").addEventListener("click", loadGallery);

["eventName", "eventDate"].forEach(id => {
  $(id).addEventListener("change", () => {
    loadGallery();

    // Kemas kini nama/tarikh pada gambar yang sudah siap
    if (finalBlob) {
      renderOutput().catch(e => showMessage(e.message, true));
    }
  });
});

// =====================================
// URL EVENT DETAILS
// =====================================

const params = new URLSearchParams(window.location.search);

if (params.get("name")) {
  $("eventName").value = params.get("name").slice(0, 50);
}

const urlDate = params.get("date");

if (urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate)) {
  $("eventDate").value = urlDate;
} else {
  // Tarikh tempatan (bukan UTC), format YYYY-MM-DD
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  $("eventDate").value = `${now.getFullYear()}-${month}-${day}`;
}

// =====================================
// INITIAL GALLERY
// =====================================

loadGallery();

// =====================================
// STOP CAMERA WHEN LEAVING PAGE
// =====================================

window.addEventListener("pagehide", () => {
  if (!stream) return;

  stream.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
  video.classList.remove("active");

  $("cameraPlaceholder").hidden = false;
  $("cameraStatus").textContent = "CAMERA OFF";
  $("takePhoto").disabled = true;
  $("startCamera").textContent = "Start camera";
});
