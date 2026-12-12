import { ROLE_IDS, ROLE_SLOT_LABELS, normalizeRoleId } from "./state.js";

const DB_NAME = "cc27_vision_db";
const DB_VERSION = 1;
const STORE_NAME = "photos";
const MAX_DIMENSION = 1280;

const LEGACY_THEME_MAP = {
  athlete: "role1",
  model: "role2",
  boss: "role3",
  runway: "all"
};

export function buildStarterVisions(roles = null) {
  const roleCards = ROLE_IDS.map((roleId, idx) => {
    const role = roles && roles[roleId] ? roles[roleId] : null;
    const roleLabel =
      (role && typeof role.name === "string" && role.name.trim()) ||
      ROLE_SLOT_LABELS[roleId];
    const caption =
      (role && typeof role.target2027 === "string" && role.target2027.trim()) ||
      `Define your 2027 target for ${roleLabel}.`;
    return {
      id: `starter-${roleId}`,
      roleId,
      roleLabel,
      theme: roleId,
      caption,
      isStarter: true,
      createdAt: `2027-01-01T00:00:0${idx}.000Z`
    };
  });

  roleCards.push({
    id: "starter-all",
    roleId: "all",
    roleLabel: "2027 Standard",
    theme: "all",
    caption: "Unbroken daily execution across every 2027 role.",
    isStarter: true,
    createdAt: "2027-01-01T00:00:03.000Z"
  });

  return roleCards;
}

function normalizeUploadedPhoto(record, roles = null) {
  if (!record || typeof record !== "object") {
    return record;
  }
  const canonicalRole =
    record.roleId === "all"
      ? "all"
      : normalizeRoleId(record.roleId) || record.roleId;
  const liveRoleName =
    canonicalRole !== "all" &&
    roles &&
    roles[canonicalRole] &&
    typeof roles[canonicalRole].name === "string" &&
    roles[canonicalRole].name.trim()
      ? roles[canonicalRole].name.trim()
      : null;
  const roleLabel =
    liveRoleName ||
    (canonicalRole === "all"
      ? "2027 Standard"
      : record.roleLabel || ROLE_SLOT_LABELS[canonicalRole] || "Vision");
  const rawTheme = record.theme || canonicalRole;
  const theme = LEGACY_THEME_MAP[rawTheme] || rawTheme || "role1";
  return {
    ...record,
    roleId: canonicalRole,
    roleLabel,
    theme
  };
}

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

export function getAllVisions(uploadedPhotos = [], roles = null) {
  const normalizedUploads = uploadedPhotos.map((item) =>
    normalizeUploadedPhoto(item, roles)
  );
  return [...normalizedUploads, ...buildStarterVisions(roles)];
}
