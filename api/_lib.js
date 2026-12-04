// Server funksiyalari uchun umumiy kod ("_" bilan boshlangani uchun alohida endpoint bo'lmaydi).
import { ethers } from "ethers";
import { CONFIG } from "../public/js/config.js";
import { ARTIFACT } from "../public/js/artifact.js";

export { CONFIG };

export const normalizeNumber = (s) => String(s || "").replace(/\s+/g, "").toUpperCase();
export const isValidNumber = (n) => /^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(n);
export const pdfDir = () => CONFIG.pdfPath.replace(/^\/|\/$/g, "");

export function contractAddress() {
  const a = (process.env.CONTRACT_ADDRESS || CONFIG.contractAddress || "").trim();
  return ethers.isAddress(a) ? a : "";
}

export async function readContract() {
  const addr = contractAddress();
  if (!addr) throw httpError(500, "Kontrakt manzili serverda sozlanmagan (public/js/config.js yoki CONTRACT_ADDRESS).");
  const urls = process.env.RPC_URL ? [process.env.RPC_URL, ...CONFIG.rpcUrls] : CONFIG.rpcUrls;
  for (const url of urls) {
    try {
      const p = new ethers.JsonRpcProvider(url, CONFIG.chainId, { staticNetwork: true });
      await p.getBlockNumber();
      return new ethers.Contract(addr, ARTIFACT.abi, p);
    } catch {
      /* keyingi RPC */
    }
  }
  throw httpError(502, "Sepolia RPC ga ulanib bo'lmadi.");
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

/** Blob store ochiq yoki yopiq bo'lishi mumkin — avval "public", keyin "private" sinab ko'riladi. */
export const ACCESS_ORDER = process.env.BLOB_ACCESS ? [process.env.BLOB_ACCESS] : ["public", "private"];
