import { ethers } from "../vendor/ethers.min.js";
import { CONFIG } from "./config.js";
import { ARTIFACT } from "./artifact.js";

export { ethers, CONFIG, ARTIFACT };

const LS_KEY = "diplom.contract";

// ---------- Faol kontrakt: config.js → server reyestri (/api/config) → brauzer (zaxira) ----------
let remote = null; // { contractAddress, deployBlock, source }

/** Server reyestridan faol kontraktni yuklaydi. API bo'lmasa (lokal statik server) jim o'tadi. */
export async function loadRemoteConfig() {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch("/api/config", { cache: "no-store", signal: ctrl.signal });
    clearTimeout(t);
    const data = await res.json();
    remote = data?.ok ? data : null;
  } catch {
    remote = null;
  }
  return remote;
}
export const serverAvailable = () => remote !== null;
await loadRemoteConfig();

/** Kontrakt manzili: config.js ustuvor, keyin server reyestri, keyin shu brauzerda saqlangani. */
export function getContractAddress() {
  const a = (CONFIG.contractAddress || remote?.contractAddress || localStorage.getItem(LS_KEY) || "").trim();
  return ethers.isAddress(a) ? ethers.getAddress(a) : "";
}
export function saveLocalContract(address, block) {
  localStorage.setItem(LS_KEY, address);
  localStorage.setItem(LS_KEY + ".block", String(block || 0));
}
export function clearLocalContract() {
  localStorage.removeItem(LS_KEY);
  localStorage.removeItem(LS_KEY + ".block");
}
/** Manzil qayerdan olinganini bildiradi: "config", "server", "local" yoki "". */
export function contractSource() {
  if (ethers.isAddress((CONFIG.contractAddress || "").trim())) return "config";
  if (ethers.isAddress(remote?.contractAddress || "")) return "server";
  return ethers.isAddress((localStorage.getItem(LS_KEY) || "").trim()) ? "local" : "";
}
export function getDeployBlock() {
  return CONFIG.deployBlock || remote?.deployBlock || Number(localStorage.getItem(LS_KEY + ".block") || 0);
}

let readProvider;
/** MetaMask'siz o'qish uchun provider (ishlaydigan birinchi RPC). */
export async function getReadProvider() {
  if (readProvider) return readProvider;
  for (const url of CONFIG.rpcUrls) {
    try {
      const p = new ethers.JsonRpcProvider(url, CONFIG.chainId, { staticNetwork: true });
      await p.getBlockNumber();
      return (readProvider = p);
    } catch (e) {
      console.warn("RPC ishlamadi:", url, e?.message);
    }
  }
  throw new Error("Sepolia tarmog'iga ulanib bo'lmadi. Internetni tekshiring.");
}

/** Kontrakt joriy versiyami (getDiplomas va issuedBlock/documentURI maydonlari bormi). */
export async function isCurrentVersion(contract) {
  try {
    await contract.getDiplomas(0, 1);
    return true;
  } catch {
    return false;
  }
}

export async function getReadContract() {
  const addr = getContractAddress();
  if (!addr) throw new Error("Kontrakt manzili sozlanmagan (public/js/config.js).");
  return new ethers.Contract(addr, ARTIFACT.abi, await getReadProvider());
}

/** MetaMask'ga ulanish va Sepolia'ga o'tkazish. */
export async function connectWallet({ select = false, silent = false } = {}) {
  if (!window.ethereum) throw new Error("MetaMask topilmadi. Uni o'rnating: https://metamask.io");
  if (silent) {
    // Avval ruxsat berilgan bo'lsa, oynasiz ulanish (sahifa yangilanganda)
    const accounts = await window.ethereum.request({ method: "eth_accounts" });
    if (!accounts.length) return null;
  } else if (select) {
    // MetaMask akkaunt tanlash oynasini qayta ochadi
    await window.ethereum.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
  } else {
    await window.ethereum.request({ method: "eth_requestAccounts" });
  }
  if (silent) {
    const chainId = await window.ethereum.request({ method: "eth_chainId" });
    if (chainId !== CONFIG.chainIdHex) return null; // tarmoqni almashtirish uchun foydalanuvchi tugmani bosadi
    const provider = new ethers.BrowserProvider(window.ethereum);
    const signer = await provider.getSigner();
    return { provider, signer, address: await signer.getAddress() };
  }
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CONFIG.chainIdHex }] });
  } catch (e) {
    if (e.code === 4902) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: CONFIG.chainIdHex,
          chainName: CONFIG.chainName,
          nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 },
          rpcUrls: [CONFIG.rpcUrls[0]],
          blockExplorerUrls: [CONFIG.explorer],
        }],
      });
    } else throw e;
  }
  const provider = new ethers.BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  return { provider, signer, address: await signer.getAddress() };
}

/** Diplom raqamini normallashtirish: bo'shliqlarsiz, katta harflarda. */
export function normalizeNumber(s) {
  return String(s || "").replace(/\s+/g, "").toUpperCase();
}
export function idFromNumber(num) {
  return ethers.keccak256(ethers.toUtf8Bytes(normalizeNumber(num)));
}

export async function sha256File(file) {
  const buf = file instanceof ArrayBuffer ? file : await file.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return "0x" + [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function siteBase() {
  return (CONFIG.siteUrl || window.location.origin).replace(/\/+$/, "");
}
export function verifyUrl(id) {
  return `${siteBase()}/verify?id=${id}`;
}
/** Diplom PDF fayli manzili: https://btloyiha-diplom.vercel.app/a/<raqam>.pdf */
export function pdfPathname(num) {
  return `${CONFIG.pdfPath.replace(/^\/|\/$/g, "")}/${normalizeNumber(num)}.pdf`;
}
export function pdfUrl(num) {
  return `${siteBase()}/${pdfPathname(num)}`;
}
/** Diplom raqamida faqat harf, raqam, "-", "_", "." bo'lishi mumkin (fayl nomi ham bo'ladi). */
export function isValidNumber(num) {
  return /^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(normalizeNumber(num));
}

// ---------- Ro'yxat, qidiruv, raqam taklifi ----------

/** Barcha diplomlarni sahifalab o'qiydi: [{ id, d }] (eng yangisi oxirida). */
export async function listAll(contract, max = 5000) {
  const total = Math.min(Number(await contract.totalDiplomas()), max);
  const out = [];
  for (let off = 0; off < total; off += 100) {
    const [ids, list] = await contract.getDiplomas(off, 100);
    ids.forEach((id, i) => out.push({ id, d: list[i] }));
  }
  return out;
}

/**
 * Diplom raqami (to'liq yoki qismi), identifikator yoki F.I.Sh. bo'yicha qidirish.
 * To'liq raqam topilsa — faqat o'sha qaytadi.
 */
/**
 * Tekshiruvchi kiritgan matnni tahlil qiladi:
 *  - diplom havolasi: https://…/verify?id=0x…, …/verify?n=RAQAM, …/d/0x…
 *  - PDF havolasi:    https://…/a/RAQAM.pdf
 *  - identifikator:   0x… (64 belgi)
 *  - aks holda: diplom raqami yoki F.I.Sh.
 * Natija: { id } | { number } | { text }
 */
export function parseDiplomaInput(input) {
  const s = String(input || "").trim();
  const HEX = /^0x[0-9a-fA-F]{64}$/;
  if (HEX.test(s)) return { id: s.toLowerCase() };

  const looksLikeUrl = /^(https?:\/\/|www\.|\/)/i.test(s) || /^[\w-]+(\.[\w-]+)+\/\S+/.test(s);
  if (looksLikeUrl) {
    try {
      const u = new URL(/^https?:\/\//i.test(s) ? s : s.startsWith("/") ? location.origin + s : "https://" + s);
      const id = u.searchParams.get("id");
      if (id && HEX.test(id)) return { id: id.toLowerCase() };
      const n = u.searchParams.get("n");
      if (n) return { number: normalizeNumber(n) };
      const d = u.pathname.match(/\/d\/(0x[0-9a-fA-F]{64})/);
      if (d) return { id: d[1].toLowerCase() };
      const pdf = u.pathname.match(/\/([^/]+)\.pdf$/i);
      if (pdf) return { number: normalizeNumber(decodeURIComponent(pdf[1])) };
    } catch { /* oddiy matn sifatida davom etadi */ }
    return { text: s, badUrl: true };
  }
  return { text: s };
}

export async function searchDiplomas(contract, query, all = null) {
  const parsed = parseDiplomaInput(query);
  if (parsed.id) {
    const [d, ok] = await contract.getDiploma(parsed.id);
    return ok ? [{ id: parsed.id, d, exact: true }] : [];
  }
  if (parsed.number) {
    const id = idFromNumber(parsed.number);
    const [d, ok] = await contract.getDiploma(id);
    return ok ? [{ id, d, exact: true }] : [];
  }
  if (parsed.badUrl) return [];
  const q = parsed.text;
  if (!q) return [];
  const exactId = idFromNumber(q);
  const [d, ok] = await contract.getDiploma(exactId);
  if (ok) return [{ id: exactId, d, exact: true }];

  const nq = normalizeNumber(q), lq = q.toLowerCase();
  all = all || (await listAll(contract));
  return all
    .filter(({ d }) => d.diplomaNumber.includes(nq) || d.studentName.toLowerCase().includes(lq))
    .reverse();
}

/** Daraja va yil bo'yicha keyingi bo'sh diplom raqamini taklif qiladi (B-2026-000001). */
export function suggestNumber(all, degree, year) {
  const prefix = `${CONFIG.numberPrefix[degree] || "D"}-${year}-`;
  let max = 0;
  for (const { d } of all) {
    if (d.diplomaNumber.startsWith(prefix)) {
      const n = parseInt(d.diplomaNumber.slice(prefix.length), 10);
      if (n > max) max = n;
    }
  }
  return prefix + String(max + 1).padStart(CONFIG.numberDigits, "0");
}

/** Diplom kiritilgan blok va tranzaksiya ma'lumotlari. */
export async function issueInfo(contract, id, blockNumber) {
  const provider = await getReadProvider();
  const bn = Number(blockNumber);
  const [block, latest, logs] = await Promise.all([
    provider.getBlock(bn),
    provider.getBlockNumber(),
    contract.queryFilter(contract.filters.DiplomaIssued(id), bn, bn).catch(() => []),
  ]);
  const txHash = logs[0]?.transactionHash || "";
  const receipt = txHash ? await provider.getTransactionReceipt(txHash) : null;
  return { block, confirmations: latest - bn + 1, txHash, receipt };
}

/** QR kodni canvas'ga chizadi. */
export function drawQR(canvas, text, size = 240) {
  const qr = window.qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const margin = 4;
  const cell = Math.max(2, Math.floor(size / (n + margin * 2)));
  const dim = cell * (n + margin * 2);
  canvas.width = canvas.height = dim;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, dim, dim);
  ctx.fillStyle = "#000";
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (qr.isDark(r, c)) ctx.fillRect((c + margin) * cell, (r + margin) * cell, cell, cell);
  return canvas;
}

export function downloadCanvas(canvas, filename) {
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = filename;
  a.click();
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

export function fmtDate(unix) {
  const d = new Date(Number(unix) * 1000);
  return d.toLocaleString("uz-UZ", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function shortHex(h, a = 6, b = 4) {
  return h ? `${h.slice(0, a + 2)}…${h.slice(-b)}` : "";
}

const ZERO = "0x" + "0".repeat(64);
export function isZeroHash(h) {
  return !h || h === ZERO;
}

/** Kontrakt xatolarini o'zbekcha tushunarli matnga aylantirish. */
export function errText(e) {
  const map = {
    NotOwner: "Bu akkaunt kontrakt egasi emas. Faqat universitet akkaunti diplom kirita oladi.",
    AlreadyExists: "Bu raqamli diplom allaqachon kiritilgan.",
    NotFound: "Diplom topilmadi.",
    AlreadyRevoked: "Diplom allaqachon bekor qilingan.",
    EmptyField: "F.I.Sh. va diplom raqami bo'sh bo'lmasligi kerak.",
    ZeroAddress: "Manzil noto'g'ri.",
  };
  const name = e?.revert?.name || e?.info?.error?.data?.errorName;
  if (name && map[name]) return map[name];
  if (e?.code === "ACTION_REJECTED" || e?.code === 4001) return "Foydalanuvchi tranzaksiyani rad etdi.";
  if (e?.code === "CALL_EXCEPTION" && !e?.data && !name)
    return "Kontrakt bu funksiyani bajarmadi. Ehtimol, ulangan kontrakt eski versiya — universitet panelida yangi kontraktni joylang.";
  if (e?.code === "INSUFFICIENT_FUNDS") return "Sepolia ETH yetarli emas. Faucet'dan test ETH oling.";
  return e?.shortMessage || e?.reason || e?.message || String(e);
}

export function showMsg(el, text, type = "info") {
  el.className = `msg ${type}`;
  el.innerHTML = text;
  el.hidden = !text;
}
