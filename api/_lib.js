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

// ---------- Kontrakt reyestri (faol kontrakt manzili Blob'da saqlanadi) ----------
const REGISTRY_PATH = "system/contract.json";

/** Kod ichida qat'iy belgilangan manzil (CONTRACT_ADDRESS yoki config.js) — bo'lsa, u ustuvor. */
export function fixedAddress() {
  const a = (process.env.CONTRACT_ADDRESS || CONFIG.contractAddress || "").trim();
  return ethers.isAddress(a) ? ethers.getAddress(a) : "";
}

export async function readRegistry() {
  if (!blobConfigured()) return null;
  for (const access of ACCESS_ORDER) {
    try {
      const r = await get(REGISTRY_PATH, { access, useCache: false });
      if (r?.statusCode === 200) {
        const data = JSON.parse(await new Response(r.stream).text());
        if (ethers.isAddress(data?.contractAddress)) return data;
      }
    } catch {
      /* keyingi access turi */
    }
  }
  return null;
}

export async function writeRegistry(data) {
  if (!blobConfigured()) throw httpError(500, "Vercel Blob ulanmagan: Storage → Blob store yarating, loyihaga ulang va Redeploy qiling.");
  let lastErr;
  for (const access of ACCESS_ORDER) {
    try {
      await put(REGISTRY_PATH, JSON.stringify(data, null, 2), {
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
  throw httpError(500, "Reyestrni saqlab bo'lmadi: " + (lastErr?.message || lastErr));
}

/** Faol kontrakt: { address, deployBlock, source: "fixed" | "registry" } yoki null. */
export async function activeContract() {
  const fixed = fixedAddress();
  if (fixed) return { address: fixed, deployBlock: CONFIG.deployBlock || 0, source: "fixed" };
  const reg = await readRegistry();
  return reg ? { address: ethers.getAddress(reg.contractAddress), deployBlock: reg.deployBlock || 0, source: "registry", updatedAt: reg.updatedAt } : null;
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

export async function readContract(address = null) {
  const addr = address || (await activeContract())?.address;
  if (!addr) throw httpError(409, "Reyestr hali yaratilmagan: universitet panelida «Yangi kontrakt chiqarish» orqali kontrakt chiqaring.");
  return new ethers.Contract(addr, ARTIFACT.abi, await getProvider());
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
