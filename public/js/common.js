import { ethers } from "../vendor/ethers.min.js";
import { CONFIG } from "./config.js";
import { ARTIFACT } from "./artifact.js";

export { ethers, CONFIG, ARTIFACT };

// ---------- Universitetlar ro'yxati ----------
// Manba: server (/api/universities). Server bo'lmasa (lokal statik sinov): config.js + shu brauzerda
// qo'shilgan kontraktlar, ma'lumotlari to'g'ridan-to'g'ri blokcheyndan o'qiladi.
const LS_LOCAL = "diplom.localUniversities";
let universities = []; // [{ contractAddress, universityName, owner, totalDiplomas, archived, source }]
let apiOk = false;

const addr = (a) => (ethers.isAddress(a || "") ? ethers.getAddress(a) : "");
const localAddrs = () => { try { return JSON.parse(localStorage.getItem(LS_LOCAL) || "[]"); } catch { return []; } };

export async function loadUniversities() {
  let list = null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch("/api/universities", { cache: "no-store", signal: ctrl.signal });
    clearTimeout(t);
    const data = await res.json();
    if (data?.ok) list = data.universities;
  } catch { /* API yo'q */ }
  apiOk = Array.isArray(list);
  if (!apiOk) {
    const addrs = [...new Set([CONFIG.contractAddress, ...localAddrs()].map(addr).filter(Boolean))];
    list = await Promise.all(addrs.map(async (a) => {
      try {
        const c = await getReadContract(a);
        const [universityName, owner, total] = await Promise.all([c.universityName(), c.owner(), c.totalDiplomas()]);
        return { contractAddress: a, universityName, owner, totalDiplomas: Number(total), source: a === addr(CONFIG.contractAddress) ? "config" : "local" };
      } catch {
        return { contractAddress: a, universityName: "", owner: "", totalDiplomas: null, unreachable: true };
      }
    }));
  }
  universities = list.map((u) => ({ ...u, contractAddress: addr(u.contractAddress) })).filter((u) => u.contractAddress);
  return universities;
}

export const serverAvailable = () => apiOk;
/** Faol universitetlar (archived: true — arxivdagilari bilan). */
export const getUniversities = ({ archived = false } = {}) => universities.filter((u) => archived || !u.archived);
export function findUniversity(a) {
  const k = addr(a).toLowerCase();
  return k ? universities.find((u) => u.contractAddress.toLowerCase() === k) || null : null;
}
/** Server yo'q paytida kontraktni shu brauzerdagi ro'yxatga qo'shish (lokal sinov uchun). */
export function addLocalUniversity(a) {
  localStorage.setItem(LS_LOCAL, JSON.stringify([...new Set([...localAddrs(), addr(a)])]));
}
/** Asosiy kontrakt: config.js dagi yoki ro'yxatdagi birinchisi. */
export function defaultContract() {
  return addr(CONFIG.contractAddress) || getUniversities()[0]?.contractAddress || "";
}
export const getContractAddress = defaultContract;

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

export async function getReadContract(address = defaultContract()) {
  if (!ethers.isAddress(address || "")) throw new Error("Universitet kontrakti tanlanmagan.");
  return new ethers.Contract(address, ARTIFACT.abi, await getReadProvider());
}

// ---------- Mobil qurilmalar: MetaMask ilovasiga yo'naltirish ----------
export const isMobile = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
/** Joriy sahifani MetaMask ilovasining ichki brauzerida ochadigan havola. */
export function metamaskAppLink(url = location.href) {
  const u = new URL(url);
  return `https://metamask.app.link/dapp/${u.host}${u.pathname}${u.search}`;
}
/** MetaMask ichki brauzerida window.ethereum biroz kechroq paydo bo'lishi mumkin — kutamiz. */
export function waitForEthereum(ms = 2500) {
  if (window.ethereum) return Promise.resolve(window.ethereum);
  return new Promise((resolve) => {
    const done = () => resolve(window.ethereum || null);
    window.addEventListener("ethereum#initialized", done, { once: true });
    setTimeout(done, ms);
  });
}

/** MetaMask'ga ulanish va Sepolia'ga o'tkazish. Telefonda MetaMask bo'lmasa — ilovaga yo'naltiradi. */
export async function connectWallet({ select = false, silent = false } = {}) {
  await waitForEthereum(silent ? 1500 : 2500);
  if (!window.ethereum) {
    if (silent) return null;
    if (isMobile()) {
      window.location.href = metamaskAppLink();
      throw Object.assign(
        new Error(`MetaMask ilovasi ochilmoqda… Ochilmasa, <a href="${metamaskAppLink()}">shu havolani bosing</a> yoki ilovani o'rnating: <a href="https://metamask.io/download/" target="_blank" rel="noopener">metamask.io</a>.`),
        { code: "METAMASK_REDIRECT" }
      );
    }
    throw new Error(`MetaMask topilmadi. Brauzerga kengaytmani o'rnating: <a href="https://metamask.io/download/" target="_blank" rel="noopener">metamask.io</a>.`);
  }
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
/** Diplomni tekshirish havolasi: universitet kontrakti + diplom identifikatori. */
export function verifyUrl(id, contract) {
  return `${siteBase()}/verify?c=${contract}&id=${id}`;
}
export function universityUrl(contract) {
  return `/university?c=${contract}`;
}
/** Diplom PDF fayli: https://btloyiha-diplom.vercel.app/a/<kontrakt>/<raqam>.pdf */
export function pdfPathname(num, contract) {
  return `${CONFIG.pdfPath.replace(/^\/|\/$/g, "")}/${String(contract).toLowerCase()}/${normalizeNumber(num)}.pdf`;
}
export function pdfUrl(num, contract) {
  return `${siteBase()}/${pdfPathname(num, contract)}`;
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
 * Tekshiruvchi kiritgan matnni tahlil qiladi:
 *  - diplom havolasi: https://…/verify?c=0x…&id=0x…, …/verify?n=RAQAM, …/d/0x…
 *  - PDF havolasi:    https://…/a/<kontrakt>/RAQAM.pdf  (yoki eski …/a/RAQAM.pdf)
 *  - identifikator:   0x… (64 belgi)
 *  - aks holda: diplom raqami yoki F.I.Sh.
 * Natija: { id } | { number } | { text } (+ contract, agar havolada universitet ko'rsatilgan bo'lsa)
 */
export function parseDiplomaInput(input) {
  const s = String(input || "").trim();
  const HEX = /^0x[0-9a-fA-F]{64}$/;
  if (HEX.test(s)) return { id: s.toLowerCase() };

  const looksLikeUrl = /^(https?:\/\/|www\.|\/)/i.test(s) || /^[\w-]+(\.[\w-]+)+\/\S+/.test(s);
  if (looksLikeUrl) {
    try {
      const u = new URL(/^https?:\/\//i.test(s) ? s : s.startsWith("/") ? location.origin + s : "https://" + s);
      const contract = addr(u.searchParams.get("c")) || addr((u.pathname.match(/\/(0x[0-9a-fA-F]{40})\/[^/]+\.pdf$/i) || [])[1]) || undefined;
      const id = u.searchParams.get("id");
      if (id && HEX.test(id)) return { id: id.toLowerCase(), contract };
      const n = u.searchParams.get("n");
      if (n) return { number: normalizeNumber(n), contract };
      const d = u.pathname.match(/\/d\/(0x[0-9a-fA-F]{64})/);
      if (d) return { id: d[1].toLowerCase(), contract };
      const pdf = u.pathname.match(/\/([^/]+)\.pdf$/i);
      if (pdf) return { number: normalizeNumber(decodeURIComponent(pdf[1])), contract };
      if (contract && /\/university/.test(u.pathname)) return { university: contract };
    } catch { /* oddiy matn sifatida davom etadi */ }
    return { text: s, badUrl: true };
  }
  return { text: s };
}

/** Bitta universitet kontraktida qidirish. */
async function searchIn(c, parsed) {
  if (parsed.id) {
    const [d, ok] = await c.getDiploma(parsed.id);
    return ok ? [{ id: parsed.id, d, exact: true }] : [];
  }
  if (parsed.number) {
    const id = idFromNumber(parsed.number);
    const [d, ok] = await c.getDiploma(id);
    return ok ? [{ id, d, exact: true }] : [];
  }
  const q = parsed.text;
  if (!q) return [];
  const exactId = idFromNumber(q);
  const [d, ok] = await c.getDiploma(exactId);
  if (ok) return [{ id: exactId, d, exact: true }];
  const nq = normalizeNumber(q), lq = q.toLowerCase();
  return (await listAll(c))
    .filter(({ d }) => d.diplomaNumber.includes(nq) || d.studentName.toLowerCase().includes(lq))
    .reverse();
}

/**
 * Diplom qidirish: barcha universitetlarda (yoki { contract } — faqat bittasida).
 * Natija: [{ id, d, exact, contract, university }]
 */
export async function searchDiplomas(query, { contract = null } = {}) {
  const parsed = parseDiplomaInput(query);
  if (parsed.badUrl || parsed.university) return [];
  const targets = parsed.contract ? [parsed.contract] : contract ? [addr(contract)] : getUniversities({ archived: true }).map((u) => u.contractAddress);
  const results = [];
  await Promise.all(targets.map(async (a) => {
    try {
      const found = await searchIn(await getReadContract(a), parsed);
      for (const f of found) results.push({ ...f, contract: a, university: findUniversity(a) });
    } catch { /* bu kontraktni o'qib bo'lmadi */ }
  }));
  return results.sort((x, y) => (y.exact ? 1 : 0) - (x.exact ? 1 : 0));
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

// ---------- Kirish sessiyasi (sarlavhada ko'rsatish uchun) ----------
const SESSION_KEY = "diplom.session";
/** { address, contract, universityName } yoki null */
export function getSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { return null; }
}
export function setSession(s) {
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event("diplom-session"));
}

// Ro'yxat modul yuklanganda bir marta olinadi (barcha funksiyalar e'lon qilingandan keyin)
await loadUniversities();
