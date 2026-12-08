import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSeedData } from "./seed.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_DB_PATH = path.resolve(__dirname, "..", "data", "db.json");
const VERCEL_TMP_DB_PATH = path.join(os.tmpdir(), "livo-furniture-db.json");
const LOCAL_UPLOADS_DIR = path.resolve(__dirname, "..", "public", "uploads");

const KV_DB_KEY = "livo_furniture_cms_v1";

function getKvConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}

function isVercelRuntime() {
  return Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

export function getStorageMode() {
  if (getKvConfig()) return "vercel-kv";
  if (isVercelRuntime()) return "vercel-serverless";
  return "local-json";
}

async function kvGet(key) {
  const kv = getKvConfig();
  if (!kv) return null;
  const res = await fetch(`${kv.url}/get/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${kv.token}` }
  });
  if (!res.ok) return null;
  const json = await res.json();
  if (!json || json.result == null) return null;
  return typeof json.result === "string" ? JSON.parse(json.result) : json.result;
}

async function kvSet(key, value) {
  const kv = getKvConfig();
  if (!kv) return false;
  const res = await fetch(`${kv.url}/set/${encodeURIComponent(key)}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${kv.token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(value)
  });
  return res.ok;
}

export async function readDb() {
  if (getKvConfig()) {
    try {
      const existing = await kvGet(KV_DB_KEY);
      if (existing && Array.isArray(existing.products)) {
        return existing;
      }
      const seeded = createSeedData();
      await kvSet(KV_DB_KEY, seeded);
      return seeded;
    } catch (err) {
      console.error("KV read fallback:", err?.message || err);
    }
  }

  const dbPath = isVercelRuntime() ? VERCEL_TMP_DB_PATH : LOCAL_DB_PATH;
  try {
    const raw = await fs.readFile(dbPath, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.products)) {
      return parsed;
    }
  } catch {
    // Seed fresh DB below
  }

  const seeded = createSeedData();
  try {
    await writeDb(seeded);
  } catch {
    // Ignore write failure in strictly read-only environment
  }
  return seeded;
}

export async function writeDb(data) {
  if (getKvConfig()) {
    await kvSet(KV_DB_KEY, data);
    return data;
  }

  const dbPath = isVercelRuntime() ? VERCEL_TMP_DB_PATH : LOCAL_DB_PATH;
  await fs.mkdir(path.dirname(dbPath), { recursive: true });
  const tempPath = `${dbPath}.${Date.now()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tempPath, dbPath);
  return data;
}

export async function saveUploadedImage(dataUrl, filenameHint = "furniture") {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,(.+)$/i.exec(String(dataUrl || "").trim());
  if (!match) {
    throw new Error("Invalid image data. Please upload a PNG, JPG, or WebP image.");
  }

  const mime = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], "base64");

  if (buffer.length > 3.5 * 1024 * 1024) {
    throw new Error("Image is larger than 3.5MB. Please choose a smaller photo.");
  }

  // On Vercel serverless, return data URL directly (no read-only fs writes)
  if (isVercelRuntime() || getKvConfig()) {
    return dataUrl;
  }

  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  const safeBase =
    String(filenameHint)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "product";
  const fileName = `${safeBase}-${Date.now()}.${ext}`;

  await fs.mkdir(LOCAL_UPLOADS_DIR, { recursive: true });
  await fs.writeFile(path.join(LOCAL_UPLOADS_DIR, fileName), buffer);
  return `/uploads/${fileName}`;
}

export async function readMediaBlob(fileName) {
  const safeName = path.basename(String(fileName || ""));
  if (!safeName || safeName.includes("..")) return null;
  try {
    const buffer = await fs.readFile(path.join(LOCAL_UPLOADS_DIR, safeName));
    const ext = path.extname(safeName).toLowerCase();
    const contentType = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    return { buffer, contentType };
  } catch {
    return null;
  }
}
