import {
  ethers, CONFIG, ARTIFACT, getContractAddress, saveLocalContract, getReadContract,
  connectWallet, normalizeNumber, sha256File, verifyUrl, drawQR, downloadCanvas,
  esc, fmtDate, errText, showMsg,
} from "./common.js";

const $ = (id) => document.getElementById(id);
const ZERO = ethers.ZeroHash;

let wallet = null; // { signer, address }
let owner = "";

$("fYear").value = new Date().getFullYear();

const isOwner = () => wallet && owner && wallet.address.toLowerCase() === owner.toLowerCase();
const link = (path, text) => `<a href="${CONFIG.explorer}/${path}" target="_blank" rel="noopener">${text}</a>`;

// ---------- Hamyon ----------
$("connectBtn").onclick = async () => {
  try {
    wallet = await connectWallet();
    $("walletInfo").innerHTML = `<span class="mono">${wallet.address}</span>`;
    $("connectBtn").textContent = "Ulangan ✓";
    showMsg($("walletMsg"), "");
    await refresh();
  } catch (e) {
    showMsg($("walletMsg"), errText(e), "err");
  }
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
    showMsg(msg, `<b>Kontrakt joylandi!</b><br>
      Manzil: <span class="mono">${address}</span> (${link(`address/${address}`, "Etherscan")})<br>
      Blok: <b>${receipt.blockNumber}</b><br><br>
      Endi <span class="mono">public/js/config.js</span> fayliga yozing va Vercel'ga qayta deploy qiling:<br>
      <span class="mono">contractAddress: "${address}",<br>deployBlock: ${receipt.blockNumber},</span><br><br>
      Ungacha manzil faqat shu brauzerda saqlanadi.`, "ok");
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
  $("deployCard").hidden = !!addr;
  if (!addr) return;

  try {
    const c = await getReadContract();
    const [name, own, total] = await Promise.all([c.universityName(), c.owner(), c.totalDiplomas()]);
    owner = own;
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
    $("issueCard").hidden = !isOwner();
    $("listCard").hidden = false;
    await loadList(c, total);
  } catch (e) {
    showMsg($("walletMsg"), errText(e), "err");
  }
}

// ---------- Diplom kiritish ----------
$("issueForm").onsubmit = async (e) => {
  e.preventDefault();
  const msg = $("issueMsg");
  if (!isOwner()) return showMsg(msg, "Faqat kontrakt egasi diplom kirita oladi.", "err");

  const name = $("fName").value.trim().replace(/\s+/g, " ");
  const degree = $("fDegree").value;
  const spec = $("fSpec").value.trim();
  const num = normalizeNumber($("fNum").value);
  const year = Number($("fYear").value);
  const file = $("fPdf").files[0];

  try {
    $("issueBtn").disabled = true;
    $("issued").hidden = true;
    const c = new ethers.Contract(getContractAddress(), ARTIFACT.abi, wallet.signer);
    const id = await c.computeId(num);
    const [, exists] = await c.getDiploma(id);
    if (exists) throw new Error(`«${num}» raqamli diplom allaqachon kiritilgan.`);

    const docHash = file ? await sha256File(file) : ZERO;
    showMsg(msg, "MetaMask'da tranzaksiyani tasdiqlang…", "info");
    const tx = await c.issueDiploma(name, degree, spec, num, year, docHash);
    showMsg(msg, `Tarmoqqa yozilmoqda… ${link(`tx/${tx.hash}`, "tranzaksiya")}`, "info");
    await tx.wait();

    const url = verifyUrl(id);
    showMsg(msg, `<b>Diplom muvaffaqiyatli kiritildi!</b> ${link(`tx/${tx.hash}`, "Tranzaksiyani ko'rish")}`, "ok");
    $("issuedInfo").innerHTML = `
      <dt>F.I.Sh.</dt><dd>${esc(name)}</dd>
      <dt>Diplom raqami</dt><dd>${esc(num)}</dd>
      <dt>Tekshirish havolasi</dt><dd class="mono"><a href="${url}" target="_blank">${esc(url)}</a></dd>
      <dt>Identifikator</dt><dd class="mono">${id}</dd>
      <dt>PDF xeshi</dt><dd class="mono">${docHash === ZERO ? '<span class="muted">kiritilmagan</span>' : docHash}</dd>`;
    drawQR($("qr"), url, 440);
    $("dlQr").onclick = () => downloadCanvas($("qr"), `diplom-${num}-qr.png`);
    $("copyLink").onclick = async () => { await navigator.clipboard.writeText(url); $("copyLink").textContent = "Nusxalandi ✓"; };
    $("issued").hidden = false;
    $("issueForm").reset();
    $("fYear").value = new Date().getFullYear();
    await refresh();
  } catch (e) {
    showMsg(msg, errText(e), "err");
  } finally {
    $("issueBtn").disabled = false;
  }
};

// ---------- Ro'yxat va bekor qilish ----------
async function loadList(c, total) {
  const n = Number(total);
  const tbody = $("list");
  if (!n) { tbody.innerHTML = `<tr><td colspan="5" class="muted">Hali diplom kiritilmagan.</td></tr>`; return; }

  const limit = Math.min(n, 100); // oxirgi 100 tasi
  const idx = Array.from({ length: limit }, (_, i) => n - 1 - i);
  const ids = await Promise.all(idx.map((i) => c.diplomaIdAt(i)));
  const rows = await Promise.all(ids.map((id) => c.getDiploma(id)));

  tbody.innerHTML = rows.map(([d], i) => `
    <tr>
      <td class="mono"><a href="/verify?id=${ids[i]}" target="_blank">${esc(d.diplomaNumber)}</a></td>
      <td>${esc(d.studentName)}<div class="muted">${fmtDate(d.issuedAt)}</div></td>
      <td>${esc(d.degree)} · ${d.graduationYear}</td>
      <td>${d.revoked ? `<span class="pill bad">Bekor qilingan</span><div class="muted">${esc(d.revokeReason)}</div>` : '<span class="pill ok">Haqiqiy</span>'}</td>
      <td>${isOwner() && !d.revoked ? `<button class="danger small" data-revoke="${ids[i]}" data-num="${esc(d.diplomaNumber)}">Bekor qilish</button>` : ""}</td>
    </tr>`).join("") + (n > limit ? `<tr><td colspan="5" class="muted">… va yana ${n - limit} ta</td></tr>` : "");

  tbody.querySelectorAll("[data-revoke]").forEach((b) => (b.onclick = () => revoke(b.dataset.revoke, b.dataset.num)));
}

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
refresh();
