import {
  ethers, CONFIG, ARTIFACT, getContractAddress, saveLocalContract, getReadContract,
  connectWallet, normalizeNumber, sha256File, verifyUrl, drawQR, downloadCanvas,
  esc, fmtDate, errText, showMsg, idFromNumber, isValidNumber, pdfPathname, pdfUrl,
  listAll, suggestNumber, isCurrentVersion, getReadProvider, clearLocalContract, contractSource,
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

// ---------- Hamyon ----------
const DISCONNECTED = "diplom.disconnected";

function showWallet() {
  const on = !!wallet;
  $("walletInfo").innerHTML = on ? `<span class="mono">${wallet.address}</span>` : "Ulanmagan";
  $("connectBtn").textContent = on ? "Ulangan ✓" : "MetaMask'ga ulanish";
  $("connectBtn").disabled = on;
  $("reconnectBtn").hidden = !on;
  $("disconnectBtn").hidden = !on;
}

async function doConnect(opts) {
  try {
    const w = await connectWallet(opts);
    if (!w) return; // jim ulanish imkoni bo'lmadi
    wallet = w;
    localStorage.removeItem(DISCONNECTED);
    showWallet();
    showMsg($("walletMsg"), "");
    await refresh();
  } catch (e) {
    if (!opts?.silent) showMsg($("walletMsg"), errText(e), "err");
  }
}

$("connectBtn").onclick = () => doConnect();
// Qayta ulanish: MetaMask'da akkaunt tanlash oynasi qayta ochiladi
$("reconnectBtn").onclick = () => doConnect({ select: true });
$("disconnectBtn").onclick = async () => {
  wallet = null;
  localStorage.setItem(DISCONNECTED, "1");
  try { await window.ethereum?.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }); } catch { /* eski MetaMask */ }
  showWallet();
  showMsg($("walletMsg"), "Hamyon uzildi.", "info");
  await refresh();
};

// ---------- Kontraktga ulanish ----------
$("useContractBtn").onclick = async () => {
  const msg = $("contractMsg");
  const a = $("contractInput").value.trim();
  if (!ethers.isAddress(a)) return showMsg(msg, "Manzil noto'g'ri. 0x bilan boshlanuvchi 42 belgili manzil kiriting.", "warn");
  try {
    $("useContractBtn").disabled = true;
    showMsg(msg, "Kontrakt tekshirilmoqda…", "info");
    const address = ethers.getAddress(a);
    const provider = await getReadProvider();
    if ((await provider.getCode(address)) === "0x") throw new Error("Bu manzilda Sepolia'da kontrakt yo'q.");
    const c = new ethers.Contract(address, ARTIFACT.abi, provider);
    let name, own;
    try { [name, own] = await Promise.all([c.universityName(), c.owner()]); }
    catch { throw new Error("Bu manzildagi kontrakt diplom reyestri emas."); }
    const current = await isCurrentVersion(c);
    saveLocalContract(address, 0);
    showMsg(msg, `Ulandi: <b>${esc(name)}</b>, egasi <span class="mono">${own}</span>.${
      current ? "" : "<br><b>Diqqat:</b> bu kontrakt eski versiya — unga yangi diplom kiritib bo'lmaydi."}${
      contractSource() === "config" ? "<br><b>Diqqat:</b> config.js da boshqa manzil yozilgan, u ustuvor. Shu manzilni config.js ga yozing." : ""}`,
      current && contractSource() !== "config" ? "ok" : "warn");
    $("contractInput").value = "";
    await refresh();
  } catch (e) {
    showMsg(msg, errText(e), "err");
  } finally {
    $("useContractBtn").disabled = false;
  }
};
$("clearContractBtn").onclick = async () => {
  clearLocalContract();
  showMsg($("contractMsg"), contractSource() === "config"
    ? "Brauzerdagi manzil o'chirildi. config.js dagi manzil ishlatilmoqda."
    : "Brauzerdagi manzil o'chirildi. Yangi kontrakt joylang yoki mavjudiga ulaning.", "info");
  await refresh();
};
if (window.ethereum) {
  window.ethereum.on?.("accountsChanged", () => location.reload());
  window.ethereum.on?.("chainChanged", () => location.reload());
}

// ---------- Kontraktni joylash ----------
$("deployBtn").onclick = async () => {
  const name = $("uniName").value.trim();
  const msg = $("deployMsg");
  if (!name) return showMsg(msg, "Universitet nomini kiriting.", "warn");
  if (!wallet) return showMsg(msg, "Avval MetaMask'ga ulaning.", "warn");
  try {
    $("deployBtn").disabled = true;
    showMsg(msg, "MetaMask'da tranzaksiyani tasdiqlang…", "info");
    const factory = new ethers.ContractFactory(ARTIFACT.abi, ARTIFACT.bytecode, wallet.signer);
    const contract = await factory.deploy(name);
    const tx = contract.deploymentTransaction();
    showMsg(msg, `Joylanmoqda… ${link(`tx/${tx.hash}`, "tranzaksiya")}`, "info");
    const receipt = await tx.wait();
    const address = await contract.getAddress();
    saveLocalContract(address, receipt.blockNumber);
    showMsg(msg, "");
    showMsg($("contractMsg"), `<b>Kontrakt joylandi!</b><br>
      Manzil: <span class="mono">${address}</span> (${link(`address/${address}`, "Etherscan")})<br>
      Blok: <b>${receipt.blockNumber}</b><br><br>
      Endi <span class="mono">public/js/config.js</span> fayliga yozing va Vercel'ga qayta deploy qiling:<br>
      <span class="mono">contractAddress: "${address}",<br>deployBlock: ${receipt.blockNumber},</span><br><br>
      Ungacha manzil faqat shu brauzerda saqlanadi va PDF yuklash (server) ishlamaydi.`, "ok");
    await refresh();
  } catch (e) {
    showMsg(msg, errText(e), "err");
  } finally {
    $("deployBtn").disabled = false;
  }
};

// ---------- Holatni yangilash ----------
async function refresh() {
  const addr = getContractAddress();
  const src = contractSource();
  $("currentContract").innerHTML = addr ? link(`address/${addr}`, addr) : "ulanmagan";
  $("contractSource").textContent = src === "config" ? "(config.js — hamma uchun)" : src === "local" ? "(faqat shu brauzerda saqlangan)" : "";
  $("clearContractBtn").hidden = src !== "local";
  $("deployCard").hidden = !!addr;
  if (!addr) {
    $("registryCard").hidden = $("issueCard").hidden = $("listCard").hidden = true;
    return;
  }

  try {
    const c = await getReadContract();
    const [name, own, total] = await Promise.all([c.universityName(), c.owner(), c.totalDiplomas()]);
    owner = own;
    universityName = name;
    $("registryCard").hidden = false;
    $("registryInfo").innerHTML = `
      <dt>Universitet</dt><dd>${esc(name)}</dd>
      <dt>Kontrakt</dt><dd class="mono">${link(`address/${addr}`, addr)}</dd>
      <dt>Egasi</dt><dd class="mono">${own}</dd>
      <dt>Diplomlar soni</dt><dd>${total}</dd>
      <dt>Sizning huquqingiz</dt><dd>${
        !wallet ? '<span class="muted">Hamyon ulanmagan</span>'
        : isOwner() ? '<span class="pill ok">Egasi — diplom kirita olasiz</span>'
        : '<span class="pill bad">Ega emas — faqat ko\'rish</span>'}</dd>`;
    $("registryInfo").insertAdjacentHTML("beforeend",
      `<dt></dt><dd><button class="secondary small" id="newContractBtn">Yangi kontrakt joylash</button></dd>`);
    $("newContractBtn").onclick = () => { $("deployCard").hidden = false; $("deployCard").scrollIntoView({ behavior: "smooth" }); };

    // Eski versiyadagi kontraktni aniqlash (PDF havolasi va blok raqami yo'q)
    if (!(await isCurrentVersion(c))) {
      $("issueCard").hidden = true;
      $("listCard").hidden = true;
      $("deployCard").hidden = false;
      showMsg($("deployMsg"), `<b>Ulangan kontrakt eski versiya</b> (<span class="mono">${addr}</span>).
        U PDF havolasi va blok raqamini saqlay olmaydi, shuning uchun diplom kiritishda «execution reverted» xatosi chiqadi.
        Yangi kontraktni joylang — u avtomatik ravishda shu brauzerda ulanadi.`, "warn");
      return;
    }

    $("issueCard").hidden = !isOwner();
    $("listCard").hidden = false;

    allDiplomas = await listAll(c);
    renderList();
    if (!numTouched || !$("fNum").value) proposeNumber();
  } catch (e) {
    showMsg($("walletMsg"), errText(e), "err");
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
// Sahifa ochilganda: ilgari ruxsat berilgan bo'lsa, hamyonga avtomatik qayta ulanish
if (window.ethereum && !localStorage.getItem(DISCONNECTED)) doConnect({ silent: true }).then(() => { if (!wallet) refresh(); });
else refresh();
