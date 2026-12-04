import {
  ethers, CONFIG, ARTIFACT, getReadContract, connectWallet, normalizeNumber, sha256File,
  verifyUrl, drawQR, downloadCanvas, esc, fmtDate, errText, showMsg, idFromNumber, isValidNumber,
  pdfPathname, pdfUrl, listAll, suggestNumber, isCurrentVersion, loadUniversities, getUniversities,
  serverAvailable, addLocalUniversity, universityUrl, getSession, setSession, shortHex,
  isMobile, metamaskAppLink,
} from "./common.js";
import { renderDiploma, diplomaPdf } from "./diploma.js";

const $ = (id) => document.getElementById(id);
const ZERO = ethers.ZeroHash;
const OTHER = "__other";

let wallet = null;        // { signer, address }
let myUnis = [];          // shu akkauntga tegishli universitetlar (faol)
let current = null;       // tanlangan universitet: { contractAddress, universityName, owner }
let role = "none";        // none | owner | old | new
let universityName = "";
let allDiplomas = [];     // [{ id, d }] — tanlangan universitetning diplomlari
let numTouched = false;   // foydalanuvchi raqamni qo'lda o'zgartirdimi
let manageOpen = false;   // "Yangi kontraktga o'tish" bo'limi ochiqmi
let contractMode = "setup"; // setup (birinchi universitet) | open (yangi, alohida universitet) | replace (joriy kontraktni almashtirish)

// ---------- Panel ko'rinishlari (URL #) ----------
const VIEWS = { "": "Universitet paneli", yaratish: "Diplom yaratish", diplomlar: "Diplomlar ro'yxati", ochish: "Universitet ochish" };
const currentView = () => { const h = location.hash.slice(1); return h in VIEWS ? h : ""; };

const contractAddr = () => current?.contractAddress || "";
const isOwner = () => role === "owner";
const link = (path, text) => `<a href="${CONFIG.explorer}/${path}" target="_blank" rel="noopener">${text}</a>`;

// ---------- Forma: boshlang'ich qiymatlar ----------
$("fYear").value = new Date().getFullYear();
$("fRector").value = localStorage.getItem("diplom.rector") || "";
$("fRector").onchange = () => localStorage.setItem("diplom.rector", $("fRector").value.trim());

// Ta'lim yo'nalishlari ro'yxati
$("fSpecSel").innerHTML =
  `<option value="" disabled selected>— Yo'nalishni tanlang —</option>` +
  CONFIG.specialties.map((s) => `<option>${esc(s)}</option>`).join("") +
  `<option value="${OTHER}">Boshqa (qo'lda kiritish)…</option>`;
$("fSpecSel").onchange = () => {
  const other = $("fSpecSel").value === OTHER;
  $("fSpec").hidden = !other;
  $("fSpec").required = other;
  if (other) $("fSpec").focus();
};
const specialty = () => ($("fSpecSel").value === OTHER ? $("fSpec").value.trim() : $("fSpecSel").value);

// Diplom raqami: avtomatik taklif + qo'lda o'zgartirish
function proposeNumber() {
  $("fNum").value = suggestNumber(allDiplomas, $("fDegree").value, $("fYear").value || new Date().getFullYear());
  numTouched = false;
  onNumberChange();
}
let numTimer;
function onNumberChange() {
  const num = normalizeNumber($("fNum").value);
  $("pdfUrlHint").textContent = num && isValidNumber(num) && contractAddr() ? `Havola: ${pdfUrl(num, contractAddr())}` : "";
  const hint = $("numHint");
  clearTimeout(numTimer);
  if (!num) return (hint.textContent = "");
  if (!isValidNumber(num)) return (hint.innerHTML = `<span style="color:var(--bad)">— noto'g'ri belgilar</span>`);
  if (allDiplomas.some(({ d }) => d.diplomaNumber === num)) return (hint.innerHTML = `<span style="color:var(--bad)">— band</span>`);
  hint.textContent = "— tekshirilmoqda…";
  numTimer = setTimeout(async () => {
    try {
      const [, exists] = await (await getReadContract(contractAddr())).getDiploma(idFromNumber(num));
      if (normalizeNumber($("fNum").value) !== num) return;
      hint.innerHTML = exists ? `<span style="color:var(--bad)">— band</span>` : `<span style="color:var(--ok)">— bo'sh ✓</span>`;
    } catch { hint.textContent = ""; }
  }, 400);
}
$("fNum").oninput = () => { numTouched = true; onNumberChange(); };
$("numBtn").onclick = proposeNumber;
$("fDegree").onchange = $("fYear").onchange = () => { if (!numTouched) proposeNumber(); };

// Hujjat rejimi: yasash yoki o'z faylini yuklash
const docMode = () => document.querySelector('input[name="docMode"]:checked').value;
document.querySelectorAll('input[name="docMode"]').forEach((r) => (r.onchange = () => {
  const file = docMode() === "file";
  $("fPdf").hidden = !file;
  $("fPdf").required = file;
  $("previewBtn").hidden = file;
  $("issueBtn").textContent = file ? "Tarmoqqa kiritish" : "Yasash va tarmoqqa kiritish";
}));

function formData() {
  const num = normalizeNumber($("fNum").value);
  const id = idFromNumber(num);
  return {
    university: universityName,
    studentName: $("fName").value.trim().replace(/\s+/g, " "),
    degree: $("fDegree").value,
    specialty: specialty(),
    diplomaNumber: num,
    graduationYear: Number($("fYear").value),
    rector: $("fRector").value.trim(),
    issuedDate: new Date(),
    id,
    url: verifyUrl(id, contractAddr()),
  };
}

$("previewBtn").onclick = () => {
  if (!$("issueForm").reportValidity()) return;
  renderDiploma($("diplomaCanvas"), formData());
  $("previewBox").hidden = false;
  $("dlPdf").hidden = true;
  $("previewNote").textContent = "Ko'rib chiqish. PDF tarmoqqa kiritilgandan keyin beriladi.";
  $("previewBox").scrollIntoView({ behavior: "smooth", block: "nearest" });
};

// ---------- Kirish / chiqish ----------
// Telefonda MetaMask kengaytmasi yo'q — sayt MetaMask ilovasining ichki brauzerida ochiladi
if (isMobile() && !window.ethereum) {
  $("mobileHint").hidden = false;
  $("openAppBtn").href = metamaskAppLink();
}

function showView() {
  const inside = !!wallet;
  $("loginCard").hidden = inside;
  $("sessionCard").hidden = !inside;
  if (!inside) ["statsBox", "registryCard", "contractCard", "issueCard", "listCard"].forEach((id) => ($(id).hidden = true));
  applyView();
}

/** #yaratish / #diplomlar / #ochish — qaysi bo'limlar ko'rinishini va kontrakt bo'limi rejimini belgilaydi. */
function applyView() {
  const v = currentView();
  document.body.dataset.view = v || "dashboard";
  const tt = document.querySelector(".top-title");
  if (tt) tt.textContent = v ? VIEWS[v] : (role === "owner" ? "Boshqaruv paneli" : VIEWS[""]);
  document.title = `${v ? VIEWS[v] : "Universitet paneli"} — Diplom reyestri`;
  const owner = role === "owner";
  $("quickIssue").hidden = $("quickList").hidden = !owner;
  if (!wallet) return;

  // Kontrakt bo'limi rejimi
  contractMode = v === "ochish" ? (role === "new" ? "setup" : "open") : (role === "new" ? "setup" : "replace");
  const TXT = {
    setup: ["Universitetni ro'yxatdan o'tkazish", "Ro'yxatdan o'tish",
      "Sepolia'da universitetingiz uchun diplom reyestri (kontrakt) yaratiladi va <b>universitetlar ro'yxatiga avtomatik qo'shiladi</b>. Kirgan akkauntingiz universitet akkaunti bo'ladi."],
    open: ["Yangi universitet ochish", "Universitet ochish",
      "Yangi, <b>alohida</b> universitet uchun kontrakt chiqariladi va ro'yxatga qo'shiladi. Mavjud universitetlaringiz o'zgarmaydi — ular orasida sessiya oynasidagi tanlov orqali almashasiz."],
    replace: ["Yangi kontraktga o'tish", "Yangi kontrakt chiqarish",
      "Joriy universitet uchun yangi versiyadagi kontrakt chiqariladi va eskisining o'rnini egallaydi."],
  }[contractMode];
  $("contractTitle").textContent = TXT[0];
  $("deployBtn").textContent = TXT[1];
  $("contractLead").innerHTML = TXT[2];
  const warn = [];
  if (contractMode === "replace") warn.push("Yangi kontrakt chiqarilsa, joriy kontrakt arxivga o'tadi: undagi diplomlar haqiqiyligicha qoladi va arxiv bo'limida ko'rinadi.");
  if (!serverAvailable()) warn.push("Server (API) topilmadi: universitet faqat shu brauzerdagi ro'yxatga qo'shiladi. Saytning Vercel'dagi manzilidan foydalaning.");
  showMsg($("deployWarn"), warn.join("<br>"), "warn");
  if (contractMode === "open") { if ($("uniName").value === universityName) $("uniName").value = ""; }
  else if (!$("uniName").value && universityName) $("uniName").value = universityName;

  $("contractCard").hidden = !(v === "ochish" || role === "new" || role === "old" || (owner && manageOpen));
  if (!owner && (v === "yaratish" || v === "diplomlar"))
    showMsg($("sessionMsg"), role === "new"
      ? "Diplom yaratish uchun avval universitet oching: <a href=\"#ochish\">🏫 Universitet ochish</a>."
      : "Diplom yaratish uchun universitet kontraktini yangilang (Boshqaruv paneli → «Yangi kontrakt chiqarish»).", "warn");
}
window.addEventListener("hashchange", () => { applyView(); window.scrollTo({ top: 0 }); });

async function login(opts = {}) {
  const msg = $("loginMsg");
  try {
    if (!opts.silent) {
      $("loginBtn").disabled = true;
      showMsg(msg, "MetaMask oynasida akkauntni tanlang va tasdiqlang…", "info");
    }
    const w = await connectWallet(opts);
    if (!w) return false;
    wallet = w;
    showMsg(msg, "");
    await refresh();
    return true;
  } catch (e) {
    if (!opts.silent) showMsg(msg, errText(e), e.code === "METAMASK_REDIRECT" ? "info" : "err");
    return false;
  } finally {
    $("loginBtn").disabled = false;
  }
}

function logout(message, { keepSession = false } = {}) {
  wallet = null;
  current = null;
  role = "none";
  manageOpen = false;
  if (!keepSession) {
    setSession(null);
    window.ethereum?.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }).catch(() => {});
  }
  showView();
  showMsg($("loginMsg"), message || "", "info");
}

$("loginBtn").onclick = () => login();
$("switchBtn").onclick = () => login({ select: true });
$("logoutBtn").onclick = () => logout("Paneldan chiqdingiz.");
// Sarlavhadagi "Chiqish" bosilsa
window.addEventListener("diplom-session", () => { if (wallet && !getSession()) logout("Paneldan chiqdingiz.", { keepSession: true }); });
if (window.ethereum) {
  window.ethereum.on?.("accountsChanged", (acc) => {
    if (!wallet) return;
    if (!acc.length) logout("MetaMask akkaunti uzildi. Qayta kiring.");
    else login({ silent: true });
  });
  window.ethereum.on?.("chainChanged", () => location.reload());
}

// ---------- Universitetni ro'yxatga olish (server) ----------
async function registerContract(address, block, replaces = "") {
  const message = [
    "Diplom reyestri: universitetni ro'yxatga olish",
    `Kontrakt: ${address}`,
    `Blok: ${block || 0}`,
    ...(replaces ? [`Almashtiradi: ${replaces}`] : []),
    `Vaqt: ${new Date().toISOString()}`,
  ].join("\n");
  const signature = await wallet.signer.signMessage(message);
  const res = await fetch("/api/universities", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, signature }),
  });
  let data = {};
  try { data = await res.json(); } catch { /* API yo'q */ }
  if (!res.ok || !data.ok) throw new Error(data.error || `Server javobi: ${res.status}`);
  await loadUniversities();
  return data.university;
}

const setStep = (n, state) => {
  const el = $(`st${n}`);
  el.classList.remove("active", "done");
  if (state) el.classList.add(state);
};

// ---------- Yangi kontrakt chiqarish (ro'yxatdan o'tish) ----------
$("deployBtn").onclick = async () => {
  const name = $("uniName").value.trim().replace(/\s+/g, " ");
  const msg = $("contractMsg");
  if (!name) return showMsg(msg, "Universitet nomini kiriting.", "warn");
  if (!wallet) return showMsg(msg, "Avval panelga kiring.", "warn");
  const taken = getUniversities().find((u) => u.universityName?.toLowerCase() === name.toLowerCase() && u.owner?.toLowerCase() !== wallet.address.toLowerCase());
  if (taken) return showMsg(msg, `«${esc(name)}» nomli universitet boshqa akkaunt bilan ro'yxatdan o'tgan. Boshqa nom kiriting.`, "warn");
  let address = "";
  const mode = contractMode;
  const replaces = mode === "replace" && current ? current.contractAddress : "";
  try {
    $("deployBtn").disabled = true;
    setStep(1, "active");
    setStep(2, null);
    showMsg(msg, "1/2 — MetaMask'da kontraktni joylash tranzaksiyasini tasdiqlang…", "info");
    const factory = new ethers.ContractFactory(ARTIFACT.abi, ARTIFACT.bytecode, wallet.signer);
    const contract = await factory.deploy(name);
    const tx = contract.deploymentTransaction();
    showMsg(msg, `1/2 — Kontrakt joylanmoqda… ${link(`tx/${tx.hash}`, "tranzaksiya")}`, "info");
    const receipt = await tx.wait();
    address = await contract.getAddress();
    setStep(1, "done");

    if (!serverAvailable()) {
      addLocalUniversity(address);
      await loadUniversities();
      showMsg(msg, `Kontrakt chiqarildi: <span class="mono">${address}</span>. Server (API) topilmadi — universitet faqat shu brauzerdagi ro'yxatga qo'shildi.`, "warn");
      manageOpen = false;
      await refresh();
      return;
    }

    setStep(2, "active");
    showMsg(msg, "2/2 — Universitetlar ro'yxatiga qo'shish: MetaMask'da xabarni imzolang (bepul, tranzaksiya emas)…", "info");
    await registerContract(address, receipt.blockNumber, replaces);
    setStep(2, "done");
    manageOpen = false;
    showMsg(msg, "");
    $("uniName").value = "";
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    await refresh(address);
    showMsg($("sessionMsg"), `<b>Tayyor!</b> «${esc(name)}» ro'yxatdan o'tdi: ${link(`address/${address}`, shortHex(address))}.
      Endi <a href="#yaratish">diplom yaratishingiz</a> mumkin. Universitet sahifasi: <a href="${universityUrl(address)}">ochish</a>.`, "ok");
  } catch (e) {
    showMsg(msg, errText(e) + (address
      ? `<br><br>Kontrakt chiqarildi (<span class="mono">${address}</span>), lekin ro'yxatga qo'shilmadi. Pastdagi «Qo'shish» tugmasi bilan qayta urinib ko'ring.`
      : ""), "err");
    if (address) $("contractInput").value = address;
    setStep(1, address ? "done" : null);
    setStep(2, null);
  } finally {
    $("deployBtn").disabled = false;
  }
};

// ---------- Mavjud kontraktni ro'yxatga qo'shish ----------
$("useContractBtn").onclick = async () => {
  const msg = $("contractMsg");
  const a = $("contractInput").value.trim();
  if (!ethers.isAddress(a)) return showMsg(msg, "Manzil noto'g'ri. 0x bilan boshlanuvchi 42 belgili manzil kiriting.", "warn");
  const address = ethers.getAddress(a);
  try {
    $("useContractBtn").disabled = true;
    if (!serverAvailable()) {
      addLocalUniversity(address);
      await loadUniversities();
      showMsg(msg, "Server (API) topilmadi — kontrakt faqat shu brauzerdagi ro'yxatga qo'shildi.", "warn");
      await refresh(address);
      return;
    }
    showMsg(msg, "MetaMask'da xabarni imzolang (bepul)…", "info");
    await registerContract(address, 0);
    $("contractInput").value = "";
    manageOpen = false;
    showMsg(msg, "");
    await refresh(address);
    showMsg($("sessionMsg"), `Universitet ro'yxatga qo'shildi: ${link(`address/${address}`, shortHex(address))}.`, "ok");
  } catch (e) {
    showMsg(msg, errText(e), "err");
  } finally {
    $("useContractBtn").disabled = false;
  }
};

$("manageBtn").onclick = () => {
  manageOpen = !manageOpen;
  if (currentView()) history.replaceState(null, "", location.pathname + location.search);
  applyView();
  if (manageOpen) $("contractCard").scrollIntoView({ behavior: "smooth", block: "start" });
};
$("uniSwitch").onchange = () => refresh($("uniSwitch").value);

// ---------- Holatni yangilash ----------
/** Shu akkauntga tegishli universitetlar (egasi blokcheynda tekshiriladi). */
async function findMyUniversities() {
  const me = wallet.address.toLowerCase();
  const list = getUniversities();
  const checked = await Promise.all(list.map(async (u) => {
    try {
      const c = await getReadContract(u.contractAddress);
      const [owner, name] = await Promise.all([c.owner(), c.universityName()]);
      return owner.toLowerCase() === me ? { ...u, owner, universityName: name, current: await isCurrentVersion(c) } : null;
    } catch {
      return null;
    }
  }));
  return checked.filter(Boolean);
}

async function refresh(preferred = null) {
  showView();
  if (!wallet) return;
  $("sessionAddr").textContent = wallet.address;

  myUnis = await findMyUniversities();
  const pick = preferred || contractAddr() || getSession()?.contract;
  current = myUnis.find((u) => u.contractAddress.toLowerCase() === String(pick).toLowerCase()) || myUnis[0] || null;
  role = !current ? "new" : current.current ? "owner" : "old";
  universityName = current?.universityName || "";

  // Sessiya va sarlavha: qaysi universitet kirgani
  setSession({ address: wallet.address, contract: contractAddr(), universityName: universityName || "Ro'yxatdan o'tmagan" });
  $("sessionUni").textContent = universityName || "Universitet ro'yxatdan o'tmagan";
  $("uniSwitch").hidden = myUnis.length < 2;
  $("uniSwitch").innerHTML = myUnis.map((u) => `<option value="${u.contractAddress}">${esc(u.universityName)} (${shortHex(u.contractAddress)})</option>`).join("");
  if (current) $("uniSwitch").value = current.contractAddress;

  const ROLE = {
    owner: '<span class="pill ok">Universitet akkaunti — diplom kirita olasiz</span>',
    old: '<span class="pill bad">Universitet kontrakti eski versiyada</span>',
    new: '<span class="pill" style="background:#eef2fb;color:var(--brand)">Bu akkaunt hali universitet sifatida ro\'yxatdan o\'tmagan</span>',
  };
  $("sessionRole").innerHTML = ROLE[role];
  const sm = $("sessionMsg");
  if (role === "new")
    showMsg(sm, "Universitetingizni ro'yxatdan o'tkazing — quyida nomini yozib <b>«Ro'yxatdan o'tish»</b> ni bosing. Agar universitetingiz boshqa akkaunt bilan ro'yxatdan o'tgan bo'lsa, «Akkauntni almashtirish» orqali o'sha akkauntga kiring.", "info");
  else if (role === "old")
    showMsg(sm, "Universitet kontrakti eski versiyada (PDF havolasi va blok raqamini saqlay olmaydi). Quyida yangi kontrakt chiqaring — eskisi arxivga o'tadi.", "warn");
  else if (sm.className.includes("info") || sm.className.includes("warn")) showMsg(sm, "");

  // Reyestr ma'lumotlari
  $("registryCard").hidden = !current;
  let c = null, total = 0n;
  if (current) {
    c = await getReadContract(contractAddr());
    total = await c.totalDiplomas().catch(() => 0n);
    $("registryInfo").innerHTML = `
      <dt>Universitet</dt><dd><a href="${universityUrl(contractAddr())}">${esc(universityName)}</a></dd>
      <dt>Kontrakt</dt><dd class="mono">${link(`address/${contractAddr()}`, contractAddr())}</dd>
      <dt>Universitet akkaunti</dt><dd class="mono">${current.owner}</dd>
      <dt>Diplomlar soni</dt><dd>${total}</dd>
      <dt>Ro'yxat</dt><dd>${current.source === "local" ? '<span class="pill bad">faqat shu brauzerda</span>' : '<span class="pill ok">universitetlar ro\'yxatida</span>'}</dd>`;
  }

  // Ro'yxatdan o'tish / yangi kontraktga o'tish (matnlar va ko'rinish — applyView)
  $("manageBtn").hidden = role !== "owner";
  if (role === "new" || role === "old") { setStep(1, null); setStep(2, null); }
  applyView();

  // Diplom kiritish va ro'yxat
  $("issueCard").hidden = role !== "owner";
  $("listCard").hidden = role !== "owner";
  $("statsBox").hidden = role !== "owner";
  if (role === "owner") {
    allDiplomas = await listAll(c);
    const yearNow = new Date().getFullYear();
    const issuedThisYear = allDiplomas.filter(({ d }) => new Date(Number(d.issuedAt) * 1000).getFullYear() === yearNow).length;
    $("statsBox").innerHTML = [
      ["📜", "s-blue", allDiplomas.length, "Jami diplomlar"],
      ["✅", "s-green", allDiplomas.filter(({ d }) => !d.revoked).length, "Haqiqiy"],
      ["⛔", "s-red", allDiplomas.filter(({ d }) => d.revoked).length, "Bekor qilingan"],
      ["📅", "s-amber", issuedThisYear, `${yearNow}-yilda kiritilgan`],
      ["📎", "s-violet", allDiplomas.filter(({ d }) => d.documentURI).length, "PDF havolasi bilan"],
    ].map(([i, cl, v, l]) => `<div class="stat"><div class="s-ico ${cl}">${i}</div><div><div class="s-val">${v}</div><div class="s-lbl">${l}</div></div></div>`).join("");
    renderList();
    if (!numTouched || !$("fNum").value) proposeNumber();
  }
}

// ---------- PDF ni saytga yuklash ----------
async function uploadPdf(blob, num, hash) {
  const message = [
    "Diplom reyestri: PDF yuklash",
    `Fayl: ${pdfPathname(num, contractAddr())}`,
    `SHA-256: ${hash}`,
    `Vaqt: ${new Date().toISOString()}`,
  ].join("\n");
  const signature = await wallet.signer.signMessage(message);
  const res = await fetch(`/api/upload?c=${contractAddr()}&n=${encodeURIComponent(num)}`, {
    method: "POST",
    headers: {
      "content-type": "application/pdf",
      "x-diplom-message": btoa(String.fromCharCode(...new TextEncoder().encode(message))),
      "x-diplom-signature": signature,
    },
    body: blob,
  });
  let data = {};
  try { data = await res.json(); } catch { /* API mavjud emas (masalan, lokal statik server) */ }
  if (!res.ok || !data.ok) throw new Error(data.error || `Server javobi: ${res.status}. (Lokal sinovda "npm run dev" — vercel dev ishlating.)`);
  return data.url;
}

// ---------- Diplom kiritish ----------
$("issueForm").onsubmit = async (e) => {
  e.preventDefault();
  const msg = $("issueMsg");
  if (!isOwner()) return showMsg(msg, "Faqat universitet akkaunti diplom kirita oladi.", "err");

  const data = formData();
  const { studentName: name, degree, specialty: spec, diplomaNumber: num, graduationYear: year } = data;
  if (!spec) return showMsg(msg, "Ta'lim yo'nalishini tanlang yoki kiriting.", "warn");
  if (!isValidNumber(num)) return showMsg(msg, "Diplom raqamida faqat harf, raqam, «-», «_», «.» bo'lishi mumkin.", "warn");
  const generate = docMode() === "gen";
  const file = generate ? null : $("fPdf").files[0];
  if (!generate && !file) return showMsg(msg, "PDF faylni tanlang.", "warn");

  try {
    $("issueBtn").disabled = true;
    $("issued").hidden = true;
    const c = new ethers.Contract(contractAddr(), ARTIFACT.abi, wallet.signer);
    const id = await c.computeId(num);
    if (id !== data.id) throw new Error("Identifikator mos kelmadi.");
    const [, exists] = await c.getDiploma(id);
    if (exists) throw new Error(`«${num}» raqamli diplom allaqachon kiritilgan. ↻ tugmasi bilan yangi raqam oling.`);

    // 1) Hujjat: yasalgan diplom yoki yuklangan fayl. Tarmoqqa aynan shu baytlarning xeshi yoziladi.
    let pdfBlob;
    if (generate) {
      showMsg(msg, "Diplom yasalmoqda…", "info");
      renderDiploma($("diplomaCanvas"), data);
      pdfBlob = diplomaPdf($("diplomaCanvas"), data);
      $("previewBox").hidden = false;
      $("dlPdf").hidden = true;
      $("previewNote").textContent = "";
    } else {
      pdfBlob = file;
    }
    const docHash = await sha256File(pdfBlob);

    // 2) PDF ni saytga joylash: https://…/a/<kontrakt>/<raqam>.pdf
    let documentURI = "";
    if ($("fUpload").checked) {
      showMsg(msg, "PDF saytga yuklanmoqda — MetaMask'da xabarni imzolang (bepul, tranzaksiya emas)…", "info");
      try {
        documentURI = await uploadPdf(pdfBlob, num, docHash);
      } catch (err) {
        const go = confirm(`PDF saytga yuklanmadi:\n${errText(err)}\n\nDiplomni PDF havolasisiz tarmoqqa kiritishni davom ettirasizmi?`);
        if (!go) throw err;
      }
    }

    // 3) Tranzaksiya
    showMsg(msg, "MetaMask'da tranzaksiyani tasdiqlang…", "info");
    const tx = await c.issueDiploma(name, degree, spec, num, year, docHash, documentURI);

    // Yasalgan PDF ni darhol beramiz (sahifa yopilib qolsa ham fayl yo'qolmasin)
    const pdfName = `diplom-${num}.pdf`;
    if (generate) {
      const download = () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(pdfBlob);
        a.download = pdfName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      };
      $("dlPdf").onclick = download;
      $("dlPdf").hidden = false;
      $("previewNote").innerHTML = documentURI
        ? `Asl PDF saytga joylandi: <a href="${esc(documentURI)}" target="_blank">${esc(documentURI)}</a>`
        : `<b>Muhim:</b> faqat shu PDF fayl asl nusxa hisoblanadi — uni saqlab, bitiruvchiga topshiring.`;
      download();
    }

    showMsg(msg, `Tarmoqqa yozilmoqda… ${link(`tx/${tx.hash}`, "tranzaksiya")}`, "info");
    const receipt = await tx.wait();

    const url = data.url;
    showMsg(msg, `<b>Diplom muvaffaqiyatli kiritildi!</b> ${link(`tx/${tx.hash}`, "Tranzaksiya")} · ${link(`block/${receipt.blockNumber}`, `Blok #${receipt.blockNumber}`)}`, "ok");
    $("issuedInfo").innerHTML = `
      <dt>F.I.Sh.</dt><dd>${esc(name)}</dd>
      <dt>Diplom raqami</dt><dd>${esc(num)}</dd>
      <dt>Tekshirish havolasi</dt><dd class="mono"><a href="${url}" target="_blank">${esc(url)}</a></dd>
      <dt>PDF havolasi</dt><dd class="mono">${documentURI ? `<a href="${esc(documentURI)}" target="_blank">${esc(documentURI)}</a>` : '<span class="muted">kiritilmagan</span>'}</dd>
      <dt>PDF xeshi</dt><dd class="mono">${docHash === ZERO ? '<span class="muted">kiritilmagan</span>' : docHash}</dd>
      <dt>Blok</dt><dd>${link(`block/${receipt.blockNumber}`, `#${receipt.blockNumber}`)}</dd>
      <dt>Tranzaksiya</dt><dd class="mono">${link(`tx/${tx.hash}`, tx.hash)}</dd>`;
    drawQR($("qr"), url, 440);
    $("dlQr").onclick = () => downloadCanvas($("qr"), `diplom-${num}-qr.png`);
    $("copyLink").onclick = async () => { await navigator.clipboard.writeText(url); $("copyLink").textContent = "Nusxalandi ✓"; };
    $("issued").hidden = false;

    $("issueForm").reset();
    $("fYear").value = new Date().getFullYear();
    $("fRector").value = localStorage.getItem("diplom.rector") || "";
    $("fSpecSel").onchange();
    document.querySelector('input[name="docMode"]:checked').onchange();
    numTouched = false;
    await refresh();
  } catch (e) {
    showMsg(msg, errText(e), "err");
  } finally {
    $("issueBtn").disabled = false;
  }
};

// ---------- Ro'yxat, qidiruv va bekor qilish ----------
function renderList() {
  const tbody = $("list");
  const q = $("listSearch").value.trim();
  const nq = normalizeNumber(q), lq = q.toLowerCase();
  const rows = allDiplomas
    .filter(({ d }) => !q || d.diplomaNumber.includes(nq) || d.studentName.toLowerCase().includes(lq))
    .reverse();
  $("listCount").textContent = `(${allDiplomas.length})`;

  if (!allDiplomas.length) { tbody.innerHTML = `<tr><td colspan="6" class="muted">Hali diplom kiritilmagan.</td></tr>`; return; }
  if (!rows.length) { tbody.innerHTML = `<tr><td colspan="6" class="muted">«${esc(q)}» bo'yicha diplom topilmadi.</td></tr>`; return; }

  const shown = rows.slice(0, 200);
  tbody.innerHTML = shown.map(({ id, d }) => `
    <tr>
      <td class="mono"><a href="/verify?c=${contractAddr()}&id=${id}" target="_blank">${esc(d.diplomaNumber)}</a>${d.documentURI ? `<div><a class="muted" href="${esc(d.documentURI)}" target="_blank">PDF</a></div>` : ""}</td>
      <td>${esc(d.studentName)}<div class="muted">${fmtDate(d.issuedAt)}</div></td>
      <td>${esc(d.degree)} · ${d.graduationYear}<div class="muted">${esc(d.specialty)}</div></td>
      <td>${link(`block/${d.issuedBlock}`, `#${d.issuedBlock}`)}</td>
      <td>${d.revoked ? `<span class="pill bad">Bekor qilingan</span><div class="muted">${esc(d.revokeReason)}</div>` : '<span class="pill ok">Haqiqiy</span>'}</td>
      <td>${isOwner() && !d.revoked ? `<button class="danger small" data-revoke="${id}" data-num="${esc(d.diplomaNumber)}">Bekor qilish</button>` : ""}</td>
    </tr>`).join("") + (rows.length > shown.length ? `<tr><td colspan="6" class="muted">… va yana ${rows.length - shown.length} ta. Qidiruvdan foydalaning.</td></tr>` : "");

  tbody.querySelectorAll("[data-revoke]").forEach((b) => (b.onclick = () => revoke(b.dataset.revoke, b.dataset.num)));
}
$("listSearch").oninput = renderList;

async function revoke(id, num) {
  const reason = prompt(`«${num}» diplomini bekor qilish sababi:`);
  if (reason === null) return;
  const msg = $("listMsg");
  try {
    const c = new ethers.Contract(contractAddr(), ARTIFACT.abi, wallet.signer);
    showMsg(msg, "MetaMask'da tasdiqlang…", "info");
    const tx = await c.revokeDiploma(id, reason.trim() || "Sabab ko'rsatilmagan");
    showMsg(msg, `Yozilmoqda… ${link(`tx/${tx.hash}`, "tranzaksiya")}`, "info");
    await tx.wait();
    showMsg(msg, `«${esc(num)}» diplomi bekor qilindi.`, "ok");
    await refresh();
  } catch (e) {
    showMsg(msg, errText(e), "err");
  }
}

$("reloadBtn").onclick = () => refresh();
// Sahifa ochilganda: avval kirilgan bo'lsa — avtomatik qayta kirish (oynasiz)
if (getSession()) login({ silent: true }).then((ok) => { if (!ok) showView(); });
else showView();
