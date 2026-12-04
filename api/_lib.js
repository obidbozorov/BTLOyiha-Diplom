// Server funksiyalari uchun umumiy kod ("_" bilan boshlangani uchun alohida endpoint bo'lmaydi).
import { ethers } from "ethers";
import { get, put } from "@vercel/blob";
import { CONFIG } from "../public/js/config.js";
import { ARTIFACT } from "../public/js/artifact.js";

export { CONFIG, ARTIFACT };

export const normalizeNumber = (s) => String(s || "").replace(/\s+/g, "").toUpperCase();
export const isValidNumber = (n) => /^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(n);
export const pdfDir = () => CONFIG.pdfPath.replace(/^\/|\/$/g, "");

/** Blob store ochiq yoki yopiq bo'lishi mumkin — avval "public", keyin "private" sinab ko'riladi. */
export const ACCESS_ORDER = process.env.BLOB_ACCESS ? [process.env.BLOB_ACCESS] : ["public", "private"];
export const blobConfigured = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

// ---------- Universitetlar ro'yxati (Blob: system/universities.json) ----------
// Har bir universitet o'z DiplomaRegistry kontraktiga ega. Ro'yxat elementi:
// { contractAddress, universityName, owner, deployBlock, addedAt, archived?, source? }
const LIST_PATH = "system/universities.json";
const LEGACY_PATH = "system/contract.json"; // oldingi versiyadagi yagona kontrakt

async function readJson(path) {
  if (!blobConfigured()) return null;
  for (const access of ACCESS_ORDER) {
    try {
      const r = await get(path, { access, useCache: false });
      if (r?.statusCode === 200) return JSON.parse(await new Response(r.stream).text());
    } catch {
      /* keyingi access turi */
    }
  }
  return null;
}

/** Blob'da saqlangan ro'yxat (config.js dagi kontraktsiz). */
export async function readStoredList() {
  const list = (await readJson(LIST_PATH))?.universities;
  if (Array.isArray(list)) return list.filter((u) => ethers.isAddress(u?.contractAddress));
  const legacy = await readJson(LEGACY_PATH);
  return ethers.isAddress(legacy?.contractAddress)
    ? [{ ...legacy, addedAt: legacy.updatedAt || null }]
    : [];
}

export async function writeStoredList(universities) {
  if (!blobConfigured()) throw httpError(500, "Vercel Blob ulanmagan: Storage → Blob store yarating, loyihaga ulang va Redeploy qiling.");
  let lastErr;
  for (const access of ACCESS_ORDER) {
    try {
      await put(LIST_PATH, JSON.stringify({ universities, updatedAt: new Date().toISOString() }, null, 2), {
        access,
        contentType: "application/json",
        addRandomSuffix: false,
        allowOverwrite: true,
        cacheControlMaxAge: 60,
      });
      return;
    } catch (e) {
      lastErr = e;
    }
  }
  throw httpError(500, "Ro'yxatni saqlab bo'lmadi: " + (lastErr?.message || lastErr));
}

/** Kodda yozilgan kontrakt (config.js yoki CONTRACT_ADDRESS) — ro'yxatda doim bo'ladi. */
export function fixedAddress() {
  const a = (process.env.CONTRACT_ADDRESS || CONFIG.contractAddress || "").trim();
  return ethers.isAddress(a) ? ethers.getAddress(a) : "";
}

/** To'liq ro'yxat: config.js dagi kontrakt + Blob'dagilar (takrorlanmasdan). */
export async function getUniversities() {
  const stored = await readStoredList();
  const out = [];
  const seen = new Set();
  const fixed = fixedAddress();
  if (fixed) {
    const s = stored.find((u) => u.contractAddress.toLowerCase() === fixed.toLowerCase());
    out.push({ ...(s || {}), contractAddress: fixed, deployBlock: s?.deployBlock || CONFIG.deployBlock || 0, source: "config", archived: false });
    seen.add(fixed.toLowerCase());
  }
  for (const u of stored) {
    const k = u.contractAddress.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ ...u, contractAddress: ethers.getAddress(u.contractAddress), source: "registry" });
  }
  return out;
}

export async function findUniversity(address) {
  if (!ethers.isAddress(address || "")) return null;
  return (await getUniversities()).find((u) => u.contractAddress.toLowerCase() === address.toLowerCase()) || null;
}

export async function getProvider() {
  const urls = process.env.RPC_URL ? [process.env.RPC_URL, ...CONFIG.rpcUrls] : CONFIG.rpcUrls;
  for (const url of urls) {
    try {
      const p = new ethers.JsonRpcProvider(url, CONFIG.chainId, { staticNetwork: true });
      await p.getBlockNumber();
      return p;
    } catch {
      /* keyingi RPC */
    }
  }
  throw httpError(502, "Sepolia RPC ga ulanib bo'lmadi.");
}

export async function readContract(address) {
  if (!ethers.isAddress(address || "")) throw httpError(400, "Kontrakt manzili noto'g'ri.");
  return new ethers.Contract(address, ARTIFACT.abi, await getProvider());
}

// ---------- Imzolangan xabarlar ----------
/** "Kalit: qiymat" qatorlaridan iborat xabarni tahlil qiladi. */
export function parseMessage(message) {
  return Object.fromEntries(
    String(message).split("\n").map((l) => l.split(/:\s(.*)/s).slice(0, 2)).filter((p) => p.length === 2)
  );
}

export function checkFresh(iso, maxAgeMs = 10 * 60 * 1000) {
  const t = Date.parse(iso || "");
  if (!t || Math.abs(Date.now() - t) > maxAgeMs) throw httpError(400, "Imzo muddati o'tgan. Qayta urinib ko'ring.");
}

export function recoverSigner(message, signature) {
  try {
    return ethers.verifyMessage(message, signature);
  } catch {
    throw httpError(401, "Imzo noto'g'ri.");
  }
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
