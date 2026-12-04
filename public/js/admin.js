import {
  ethers, CONFIG, ARTIFACT, getContractAddress, saveLocalContract, getReadContract,
  connectWallet, normalizeNumber, sha256File, verifyUrl, drawQR, downloadCanvas,
  esc, fmtDate, errText, showMsg, idFromNumber, isValidNumber, pdfPathname, pdfUrl,
  listAll, suggestNumber, isCurrentVersion, clearLocalContract, contractSource,
  loadRemoteConfig, serverAvailable,
} from "./common.js";
import { renderDiploma, diplomaPdf } from "./diploma.js";

const $ = (id) => document.getElementById(id);
const ZERO = ethers.ZeroHash;
const OTHER = "__other";

let wallet = null;        // { signer, address }
let owner = "";
let universityName = "";
let allDiplomas = [];     // [{ id, d }] — tarmoqdagi barcha diplomlar
let numTouched = false;   // foydalanuvchi raqamni qo'lda o'zgartirdimi

const isOwner = () => wallet && owner && wallet.address.toLowerCase() === owner.toLowerCase();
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
  $("pdfUrlHint").textContent = num && isValidNumber(num) ? `Havola: ${pdfUrl(num)}` : "";
  const hint = $("numHint");
  clearTimeout(numTimer);
  if (!num) return (hint.textContent = "");
  if (!isValidNumber(num)) return (hint.innerHTML = `<span style="color:var(--bad)">— noto'g'ri belgilar</span>`);
  const known = allDiplomas.some(({ d }) => d.diplomaNumber === num);
  if (known) return (hint.innerHTML = `<span style="color:var(--bad)">— band</span>`);
  hint.textContent = "— tekshirilmoqda…";
  numTimer = setTimeout(async () => {
    try {
      const [, exists] = await (await getReadContract()).getDiploma(idFromNumber(num));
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
    url: verifyUrl(id),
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

// ---------- Kirish / sessiya ----------
const SESSION = "diplom.session"; // sessionStorage: panelga kirilganmi
let manageOpen = false;           // "Kontraktni boshqarish" ochiqmi

function showView() {
  const inside = !!wallet;
  $("loginCard").hidden = inside;
  $("sessionCard").hidden = !inside;
  if (!inside) ["registryCard", "contractCard", "issueCard", "listCard"].forEach((id) => ($(id).hidden = true));
}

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
    sessionStorage.setItem(SESSION, "1");
    showMsg(msg, "");
    await refresh();
    return true;
  } catch (e) {
    if (!opts.silent) showMsg(msg, errText(e), "err");
    return false;
  } finally {
    $("loginBtn").disabled = false;
  }
}

function logout(message) {
  wallet = null;
  owner = "";
  manageOpen = false;
  sessionStorage.removeItem(SESSION);
  window.ethereum?.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }).catch(() => {});
  showView();
  showMsg($("loginMsg"), message || "", "info");
}

$("loginBtn").onclick = () => login();
$("switchBtn").onclick = () => login({ select: true });
$("logoutBtn").onclick = () => logout("Paneldan chiqdingiz.");
if (window.ethereum) {
  window.ethereum.on?.("accountsChanged", (acc) => {
    if (!wallet) return;
    if (!acc.length) logout("MetaMask akkaunti uzildi. Qayta kiring.");
    else login({ silent: true });
  });
  window.ethereum.on?.("chainChanged", () => location.reload());
}

// ---------- Kontraktni saytga ulash (server reyestri) ----------
async function registerContract(address, block) {
  const message = [
    "Diplom reyestri: kontraktni saytga ulash",
    `Kontrakt: ${address}`,
    `Blok: ${block || 0}`,
    `Vaqt: ${new Date().toISOString()}`,
  ].join("\n");
  const signature = await wallet.signer.signMessage(message);
  const res = await fetch("/api/config", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, signature }),
  });
  let data = {};
  try { data = await res.json(); } catch { /* API yo'q */ }
  if (!res.ok || !data.ok) throw new Error(data.error || `Server javobi: ${res.status}`);
  await loadRemoteConfig();
  clearLocalContract(); // endi manzil serverda — brauzerdagi zaxira kerak emas
  return data;
}

const setStep = (n, state) => {
  const el = $(`st${n}`);
  el.classList.remove("active", "done");
  if (state) el.classList.add(state);
};

// ---------- Yangi kontrakt chiqarish ----------
$("deployBtn").onclick = async () => {
  const name = $("uniName").value.trim();
  const msg = $("contractMsg");
  if (!name) return showMsg(msg, "Universitet nomini kiriting.", "warn");
  if (!wallet) return showMsg(msg, "Avval panelga kiring.", "warn");
  let address = "";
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
    saveLocalContract(address, receipt.blockNumber); // zaxira: server ishlamasa ham shu brauzerda ishlaydi
    setStep(1, "done");

    if (!serverAvailable()) {
      showMsg(msg, `Kontrakt chiqarildi: <span class="mono">${address}</span>.<br>Server (API) topilmadi — kontrakt faqat shu brauzerga ulandi. Saytda (Vercel) panelni ochib, «Mavjud kontraktni ulash» orqali ulang.`, "warn");
      await refresh();
      return;
    }

    setStep(2, "active");
    showMsg(msg, "2/2 — Kontrakt saytga ulanmoqda: MetaMask'da xabarni imzolang (bepul, tranzaksiya emas)…", "info");
    await registerContract(address, receipt.blockNumber);
    setStep(2, "done");
    manageOpen = false;
    await refresh();
    showMsg($("sessionMsg"), `<b>Tayyor!</b> «${esc(name)}» reyestri chiqarildi va saytga ulandi:
      ${link(`address/${address}`, address)}. Endi diplom kiritishingiz mumkin — sayt barcha foydalanuvchilar uchun shu kontraktdan foydalanadi.`, "ok");
  } catch (e) {
    showMsg(msg, errText(e) + (address
      ? `<br><br>Kontrakt chiqarildi (<span class="mono">${address}</span>), lekin saytga ulanmadi. Pastdagi «Ulash» tugmasi bilan qayta urinib ko'ring.`
      : ""), "err");
    if (address) $("contractInput").value = address;
    setStep(1, address ? "done" : null);
    setStep(2, null);
  } finally {
    $("deployBtn").disabled = false;
  }
};

// ---------- Mavjud kontraktni ulash ----------
$("useContractBtn").onclick = async () => {
  const msg = $("contractMsg");
  const a = $("contractInput").value.trim();
  if (!ethers.isAddress(a)) return showMsg(msg, "Manzil noto'g'ri. 0x bilan boshlanuvchi 42 belgili manzil kiriting.", "warn");
  const address = ethers.getAddress(a);
  try {
    $("useContractBtn").disabled = true;
    if (!serverAvailable()) {
      saveLocalContract(address, 0);
      showMsg(msg, "Server (API) topilmadi — kontrakt faqat shu brauzerga ulandi.", "warn");
      await refresh();
      return;
    }
    showMsg(msg, "MetaMask'da xabarni imzolang (bepul)…", "info");
    await registerContract(address, 0);
    $("contractInput").value = "";
    manageOpen = false;
    await refresh();
    showMsg($("sessionMsg"), `Kontrakt saytga ulandi: ${link(`address/${address}`, address)}.`, "ok");
  } catch (e) {
    showMsg(msg, errText(e), "err");
  } finally {
    $("useContractBtn").disabled = false;
  }
};

$("manageBtn").onclick = () => {
  manageOpen = !manageOpen;
  $("contractCard").hidden = !manageOpen;
  if (manageOpen) $("contractCard").scrollIntoView({ behavior: "smooth", block: "start" });
};

// ---------- Holatni yangilash ----------
const SOURCE_TEXT = {
  server: "sayt reyestri (barcha foydalanuvchilar uchun)",
  config: "public/js/config.js (kodda qat'iy yozilgan)",
  local: "faqat shu brauzer — saytga ulanmagan!",
};

async function refresh() {
  showView();
  if (!wallet) return;
  $("sessionAddr").innerHTML = link(`address/${wallet.address}`, wallet.address);

  const addr = getContractAddress();
  const src = contractSource();
  let role = "none"; // none | old | broken | owner | guest
  let c = null, total = 0n;
  if (addr) {
    try {
      c = await getReadContract();
      let name, own;
      [name, own, total] = await Promise.all([c.universityName(), c.owner(), c.totalDiplomas()]);
      owner = own;
      universityName = name;
      role = !(await isCurrentVersion(c)) ? "old" : isOwner() ? "owner" : "guest";
    } catch (e) {
      role = "broken";
      owner = "";
    }
  }

  const ROLE = {
    owner: '<span class="pill ok">Universitet akkaunti — kontrakt egasi</span>',
    guest: `<span class="pill bad">Kontrakt egasi emas — faqat ko'rish</span>`,
    none: '<span class="pill" style="background:#eef2fb;color:var(--brand)">Reyestr hali yaratilmagan</span>',
    old: '<span class="pill bad">Ulangan kontrakt eski versiya</span>',
    broken: '<span class="pill bad">Ulangan kontraktni o\'qib bo\'lmadi</span>',
  };
  $("sessionRole").innerHTML = ROLE[role];
  const sm = $("sessionMsg");
  if (role === "guest")
    showMsg(sm, `Diplom kiritish uchun kontrakt egasi akkauntiga kiring: <span class="mono">${owner}</span> — «Akkauntni almashtirish» tugmasini bosing.`, "warn");
  else if (role === "none")
    showMsg(sm, "Sayt hali birorta kontraktga ulanmagan. Quyida <b>yangi kontrakt chiqaring</b> — u saytga avtomatik ulanadi.", "info");
  else if (role === "old")
    showMsg(sm, "Ulangan kontrakt eski versiyada (PDF havolasi va blok raqamini saqlay olmaydi). Quyida yangi kontrakt chiqaring.", "warn");
  else if (role === "broken")
    showMsg(sm, `Kontraktni o'qib bo'lmadi (<span class="mono">${addr}</span>). Tarmoqni tekshiring yoki yangi kontrakt chiqaring.`, "err");
  else showMsg(sm, "");

  // Reyestr ma'lumotlari
  $("registryCard").hidden = !(role === "owner" || role === "guest" || role === "old");
  if (!$("registryCard").hidden) {
    $("registryInfo").innerHTML = `
      <dt>Universitet</dt><dd>${esc(universityName)}</dd>
      <dt>Kontrakt</dt><dd class="mono">${link(`address/${addr}`, addr)}</dd>
      <dt>Egasi</dt><dd class="mono">${owner}</dd>
      <dt>Diplomlar soni</dt><dd>${total}</dd>
      <dt>Ulanish manbai</dt><dd>${src === "local" ? `<span class="pill bad">${SOURCE_TEXT.local}</span>` : esc(SOURCE_TEXT[src] || "")}</dd>`;
  }

  // Kontraktni boshqarish: o'rnatish holatida doim, egasi uchun — tugma bilan
  const setup = role === "none" || role === "old" || role === "broken";
  $("manageBtn").hidden = role !== "owner";
  $("contractCard").hidden = !(setup || (role === "owner" && manageOpen));
  const warn = [];
  if (role === "owner") warn.push("Diqqat: yangi kontrakt chiqarilsa, sayt yangi reyestrga o'tadi. Eski kontraktdagi diplomlar blokcheynda qoladi, lekin bu saytda ko'rinmaydi.");
  if (src === "config") warn.push("Manzil public/js/config.js da qat'iy yozilgan — saytga ulash uchun u yerdagi contractAddress ni bo'sh qoldiring.");
  if (!serverAvailable()) warn.push("Server (API) topilmadi: kontrakt faqat shu brauzerga ulanadi. Saytning Vercel'dagi manzilidan foydalaning.");
  showMsg($("deployWarn"), warn.join("<br>"), "warn");
  if (!$("uniName").value && universityName) $("uniName").value = universityName;
  if (setup) { setStep(1, null); setStep(2, null); }

  // Diplom kiritish va ro'yxat
  $("issueCard").hidden = role !== "owner";
  $("listCard").hidden = !(role === "owner" || role === "guest");
  if (role === "owner" || role === "guest") {
    allDiplomas = await listAll(c);
    renderList();
    if (role === "owner" && (!numTouched || !$("fNum").value)) proposeNumber();
  }
}


// ---------- PDF ni saytga yuklash ----------
async function uploadPdf(blob, num, hash) {
  const message = [
    "Diplom reyestri: PDF yuklash",
    `Fayl: ${pdfPathname(num)}`,
    `SHA-256: ${hash}`,
    `Vaqt: ${new Date().toISOString()}`,
  ].join("\n");
  const signature = await wallet.signer.signMessage(message);
  const res = await fetch(`/api/upload?n=${encodeURIComponent(num)}`, {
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
  if (!isOwner()) return showMsg(msg, "Faqat kontrakt egasi diplom kirita oladi.", "err");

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
    const c = new ethers.Contract(getContractAddress(), ARTIFACT.abi, wallet.signer);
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

    // 2) PDF ni saytga joylash: https://…/a/<raqam>.pdf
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
      <td class="mono"><a href="/verify?id=${id}" target="_blank">${esc(d.diplomaNumber)}</a>${d.documentURI ? `<div><a class="muted" href="${esc(d.documentURI)}" target="_blank">PDF</a></div>` : ""}</td>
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
    const c = new ethers.Contract(getContractAddress(), ARTIFACT.abi, wallet.signer);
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

$("reloadBtn").onclick = refresh;
// Sahifa yangilanganda: shu seansda kirilgan bo'lsa — avtomatik qayta kirish
if (window.ethereum && sessionStorage.getItem(SESSION)) login({ silent: true }).then((ok) => { if (!ok) showView(); });
else showView();
