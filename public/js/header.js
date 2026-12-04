// Barcha sahifalar uchun sarlavha: menyu + "Kirish" tugmasi yoki kirgan universitet nomi.
import { getSession, setSession, shortHex, esc } from "./common.js";

const nav = document.getElementById("nav");
const path = location.pathname.replace(/\.html$/, "").replace(/\/$/, "") || "/";

function render() {
  const s = getSession();
  const active = (p) => (path === p ? ' class="active"' : "");
  nav.innerHTML = `
    <a href="/"${active("/")}>Tekshirish</a>
    <a href="/university"${active("/university")}>Universitetlar</a>
    ${s
      ? `<a href="/admin" class="uni-chip" title="Universitet paneli">
           <span class="uni-ico">🎓</span>
           <span class="uni-txt"><b>${esc(s.universityName || "Universitet")}</b><small>${shortHex(s.address, 4, 4)}</small></span>
         </a>
         <button type="button" class="secondary small" id="hdrLogout">Chiqish</button>`
      : `<a href="/admin" class="btn small login-btn"${active("/admin")}>Kirish</a>`}`;
  document.getElementById("hdrLogout")?.addEventListener("click", () => {
    setSession(null);
    window.ethereum?.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }).catch(() => {});
  });
}

render();
window.addEventListener("diplom-session", render);
window.addEventListener("storage", (e) => e.key === "diplom.session" && render());

// Sessiya MetaMask'dagi joriy akkauntga mos kelmasa (akkaunt almashtirilgan/uzilgan) — tozalaymiz
(async () => {
  const s = getSession();
  if (!s || !window.ethereum) return;
  try {
    const acc = await window.ethereum.request({ method: "eth_accounts" });
    if (!acc.map((a) => a.toLowerCase()).includes(String(s.address).toLowerCase())) setSession(null);
  } catch { /* e'tiborsiz */ }
})();
