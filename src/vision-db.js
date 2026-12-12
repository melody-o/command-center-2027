const DB_NAME = "cc27_vision_db";
const DB_VERSION = 1;
const STORE_NAME = "photos";
const MAX_DIMENSION = 1280;

export const STARTER_VISIONS = [
  {
    id: "starter-model",
    roleId: "model",
    roleLabel: "Model",
    theme: "model",
    caption: "Signed, booked and undeniable in 2027.",
    isStarter: true,
    createdAt: "2027-01-01T00:00:00.000Z"
  },
  {
    id: "starter-athlete",
    roleId: "athlete",
    roleLabel: "Athlete",
    theme: "athlete",
    caption: "Championship jiu-jitsu built in daily mat reps.",
    isStarter: true,
    createdAt: "2027-01-01T00:00:01.000Z"
  },
  {
    id: "starter-boss",
    roleId: "boss",
    roleLabel: "Own boss",
    theme: "boss",
    caption: "Paid on my own name and creative standard.",
    isStarter: true,
    createdAt: "2027-01-01T00:00:02.000Z"
  },
  {
    id: "starter-editorial",
    roleId: "all",
    roleLabel: "Editorial",
    theme: "runway",
    caption: "Camera-ready discipline every single week.",
    isStarter: true,
    createdAt: "2027-01-01T00:00:03.000Z"
  }
];

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open vision database"));
  });
}

export async function listVisionPhotos() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? req.result : [];
        items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (_) {
    return [];
  }
}

export async function saveVisionPhoto(record) {
  const db = await openDb();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteVisionPhoto(id) {
  const db = await openDb();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export function resizeImageFileToDataUrl(file, maxDim = MAX_DIMENSION) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Selected file is not a valid image"));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
        resolve({ dataUrl, width: canvas.width, height: canvas.height });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function getAllVisions(uploadedPhotos) {
  return [...uploadedPhotos, ...STARTER_VISIONS];
}
